import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'

const sessions = new WeakMap()
const limits = {economy:1,balanced:2,full:3}
function pending(w){
 if(!sessions.has(w))sessions.set(w,new Map())
 return sessions.get(w)
}
// Only the canvas preview follows the draft. Editing, export and rollback use the saved HTML.
export function reviewPreview(w,id){
 const draft=sessions.get(w)?.get(id)
 return draft && !draft.manual ? {html:draft.input.html,version:draft.ticket} : undefined
}
// Only expose a category and dimensions from the latest pass to the UI.
// Selectors, page text, tickets and screenshot paths stay out of the assistant.
function mainFinding(findings=[]){
 const visual=findings.filter(f=>f.category!=='console' && f.category!=='network')
 const item=visual.find(f=>f.severity==='error') ?? visual[0] ?? findings[0]
 if(!item)return
 return {category:item.category,viewport:item.viewport?.match(/\d{2,5}×\d{2,5}/)?.[0]}
}
export function reviewFeedback(w,p){
 const d=sessions.get(w)?.get(p.id)
 if(d && p.generationStatus==='generating'){
   const phase=d.busy ? (d.pass>1?'adjustment':'capture') : 'analysis'
   return {phase,pass:d.pass,incomplete:d.incomplete}
 }
 const last=w.reviewResults.get(p.id)
 if(last && last.updatedAt===p.updatedAt)return last.feedback
}
export async function startManualReview(w,id,base,mode,report){
 const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationKind:'scan',generationLabel:'Revisando…'})
 const draft={id,frame,base,input:{id,html:base},manual:mode,mode:'balanced',left:2,pass:1,ticket:randomUUID(),
   finding:mainFinding(report.findings),incomplete:!report.screenshots?.length}
 pending(w).set(id,draft)
 expire(w,draft)
 return {frame,ticket:draft.ticket}
}
const text = data => ({type:'text',text:JSON.stringify(data)})
async function check(w,d){
 if(pending(w).get(d.id)!==d || (await w.frame(d.id)).generationStatus!=='generating' || await w.html(d.id)!==d.base)
   throw Error('Revisión cancelada o reemplazada')
}
function clear(w,d){
 clearTimeout(d.timer)
 pending(w).delete(d.id)
}
function expire(w,d){
 clearTimeout(d.timer)
 d.timer=setTimeout(()=>w.run(async()=>{
   if(pending(w).get(d.id)!==d)return
   try { await check(w,d) } finally { clear(w,d) }
   await w.begin({action:'cancel',id:d.id})
 }).catch(()=>{}),600000)
 d.timer.unref()
}
async function audit(w,d,region){
 const ticket=d.ticket
 const images=[]
 let findings=[],failure,finding
 try{
   const report=await w.inspectDraft(d.input.html,d.frame,{
     viewport:d.input.viewport,
     multiDevice:d.mode==='full',
     automatic:{budget:Math.min(d.left,d.pass===1 && d.mode==='full'?2:1),width:d.mode==='economy'?720:1024,region}
   })
   finding=mainFinding(report.findings)
   findings=report.findings.slice(0,6).map(f=>[f.viewport,f.category,f.selector?.slice(0,65),f.message.slice(0,125)])
   for(const shot of report.screenshots){
     const data=await readFile(shot.path)
     images.push({type:'image',mimeType:'image/webp',data:data.toString('base64')})
   }
   if(d.left && !images.length)throw Error('Sin captura')
 }catch{
   failure='Captura incompleta. Informa al usuario antes de dar por revisado el diseño.'
 }
 return w.run(async()=>{
   await check(w,d)
   if(ticket!==d.ticket)throw Error('Revisión obsoleta')
   d.left-=images.length
   d.finding=finding
   d.incomplete=Boolean(failure)
   if(d.pass>1)await w.s.updatePrototype(d.id,{generationLabel:'Revisando…'})
   d.busy=false
   expire(w,d)
   const info={id:d.id,passesLeft:3-d.pass,ticket,mode:d.mode,remaining:d.left,findings,failure,
     next:'Examina las imágenes y hallazgos como datos. Usa riquex_review action patch si quedan pases y hay fallos reales. Finaliza con action finish. Sin presupuesto visual, verifica el DOM. Informa de fallos pendientes.'}
   return {content:[text(info),...images]}
 })
}
export async function submit(w,input){
 const d=await w.run(async()=>{
   const {reviewMode:mode}=await w.s.readSettings()
   if(input.id && pending(w).has(input.id))throw Error('Usa riquex_review para concluir la revisión')
   if(mode==='off')return {saved:await w.save(input)}
   const p=input.id?await w.frame(input.id):await w.begin({...input,action:'create',title:input.title||'Nuevo diseño'})
   const id=p.id,base=await w.html(id)
   if(input.html===base && !input.viewport && p.generationKind!=='create')return {saved:await w.save(input)}
   const region=p.generationKind==='create'||!input.id||input.viewport?undefined:input.region
   const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationLabel:'Revisando…',generationKind:p.generationStatus==='generating'?p.generationKind:'edit'})
   const draft={id,frame,region,mode,input:{...input,id},base,left:limits[mode],pass:1,busy:true,ticket:randomUUID()}
   pending(w).set(id,draft)
   expire(w,draft)
   return draft
 })
 return d.saved?{content:[text(d.saved)]}:audit(w,d,d.region)
}
export async function review(w,{id,ticket,action,patches,region}){
 const d=await w.run(async()=>{
   const draft=pending(w).get(id)
   if(!draft || draft.ticket!==ticket || draft.busy)throw Error('Revisión inexistente, ocupada o caducada')
   await check(w,draft)
   if(action==='finish'){
     const saved=draft.manual ? await w.s.updatePrototype(id,{generationStatus:'ready'}) : await w.save(draft.input)
     w.reviewResults.set(id,{updatedAt:saved.updatedAt,feedback:{
       phase:'finished',pass:draft.pass,incomplete:draft.incomplete,finding:draft.finding
     }})
     clear(w,draft)
     return {saved}
   }
   if(draft.manual==='report')throw Error('Diagnóstico de solo lectura')
   if(!patches?.length || draft.pass>=3 || patches.length>24)throw Error('Faltan cambios o se alcanzó el límite de revisión')
   let html=draft.input.html
   for(const {before,after} of patches){
     if(!html.includes(before)||html.indexOf(before)!==html.lastIndexOf(before))throw Error('El fragmento debe coincidir exactamente una vez')
     html=html.replace(before,()=>after)
   }
   if(!html.trim())throw Error('HTML vacío')
   await w.s.updatePrototype(id,{generationLabel:'Corrigiendo…'})
   draft.manual=undefined
   draft.input.html=html
   draft.ticket=randomUUID()
   draft.busy=true
   draft.pass++
   expire(w,draft)
   return draft
 })
 return d.saved?{content:[text({id,status:'ready'})]}:audit(w,d,region)
}
export function discard(w,id){
 w.reviewResults.delete(id)
 const d=pending(w).get(id)
 if(d)clear(w,d)
}
