import {randomUUID} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {versionOf} from './context.mjs'
import {mergeRequirements} from './kit.mjs'

const sessions = new WeakMap()
const limits = {economy:1,balanced:2,full:3}
function pending(w){
 if(!sessions.has(w))sessions.set(w,new Map())
 return sessions.get(w)
}
export function reviewing(w){
 return [...pending(w).values()].some(d=>d.busy)
}
export function clearReviews(w){
 for(const draft of pending(w).values())clearTimeout(draft.timer)
 sessions.delete(w)
 w.reviewResults.clear()
}
// Only the canvas preview follows the draft. Editing, export and rollback use the saved HTML.
export function reviewPreview(w,id){
 const draft=sessions.get(w)?.get(id)
 return draft && !draft.manual ? {html:draft.input.html,requirements:draft.input.requirements,version:draft.ticket} : undefined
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
export async function startManualReview(w,id,base,mode,report,multiDevice=false){
 const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationKind:'scan',generationLabel:'Revisando…'})
 const draft={id,frame,base,original:frame,input:{id,html:base,requirements:frame.requirements},manual:mode,mode:'balanced',multiDevice,left:2,pass:1,ticket:randomUUID(),
   stats:{auditMs:report.durationMs||0,images:report.screenshots?.length||0,changeChars:0},
   initial:report.findings,findings:report.findings,scope:report.testedViewports,checks:report.checks,verification:report.verification,
   finding:mainFinding(report.findings),incomplete:!!report.incomplete||!report.screenshots?.length}
 pending(w).set(id,draft)
 expire(w,draft)
 return {frame,ticket:draft.ticket}
}
const text = data => ({type:'text',text:JSON.stringify(data)})
async function check(w,d){
 const current=await w.frame(d.id)
 if(pending(w).get(d.id)!==d || current.generationStatus!=='generating' || versionOf(await w.html(d.id),current)!==versionOf(d.base,d.original))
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
export function applyChanges(base,patches){
 if(!patches?.length||patches.length>24)throw Error('Se requieren de 1 a 24 cambios')
 const changes=patches.map(({before,after})=>{
   const start=base.indexOf(before)
   if(!before||start<0||start!==base.lastIndexOf(before)||typeof after!=='string')
     throw Error('El fragmento debe coincidir exactamente una vez')
   return {start,end:start+before.length,after}
 }).sort((a,b)=>b.start-a.start)
 let end=base.length,html=base
 for(const c of changes){
   if(c.end>end)throw Error('Los cambios se solapan')
   html=html.slice(0,c.start)+c.after+html.slice(c.end)
   end=c.start
 }
 if(!html.trim()||html===base)throw Error('El parche no produce un documento nuevo')
 return html
}
const priority=f=>Number(f.severity==='error')*2+Number(f.category==='integration')
const keys=list=>new Set((list||[]).flatMap(f=>(f.viewport||'').split(', ').map(v=>
 [v,f.category,f.selector||f.message.replace(/\d+/g,'#').slice(0,90)].join('|'))))
const critical=list=>keys(list?.filter(f=>f.severity==='error'&&['integration','overflow','console','broken-media'].includes(f.category)))
const difference=(a,b)=>[...a].filter(x=>!b.has(x))
// Keep the full evidence locally. Collapse matching positive probes across both
// documents for MCP, retaining view-specific failures and the exact counts.
export function compactChecks(list,summary){
 if(summary?.cached)return undefined
 if(!list||list.length<=6)return list
 const names=new Set(list)
 const both=name=>names.has('Player '+name)&&names.has('HTML '+name)
 return list.flatMap(label=>{
   if(label.startsWith('HTML ')&&both(label.slice(5)))return []
   if(label.startsWith('Player ')&&both(label.slice(7)))return ['Player+HTML '+label.slice(7)]
   return [label]
 })
}
async function audit(w,d,region){
 const ticket=d.ticket,images=[],start=Date.now()
 const previous=keys(d.findings)
 let failure,report
 const extra=d.pass===3&&d.mode!=='economy'&&!d.left
 const budget=extra?1:Math.min(d.left,d.pass===1&&d.mode==='full'?2:1)
 const previousError=d.findings?.find(f=>f.severity==='error'&&f.viewport)??d.findings?.find(f=>f.viewport)
 try{
   report=await w.inspectDraft(d.input.html,d.frame,{
     viewport:d.input.viewport,multiDevice:d.multiDevice,force:!!d.manual||!!d.refresh||!!d.findings?.length,
     automatic:{budget,width:d.mode==='economy'?720:1024,region:region??(previousError?.category!=='integration'?previousError?.selector:undefined),
       target:previousError?.viewport?.match(/\d+×\d+/)?.[0],
       compact:d.compact}
   })
   for(const shot of report.screenshots){
     const data=await readFile(shot.path)
     images.push({type:'image',mimeType:'image/webp',data:data.toString('base64')})
   }
   if(budget&&!images.length)throw Error('Sin captura')
 }catch{
   failure='Inspección o captura incompleta. Informa de la cobertura pendiente.'
 }
 return w.run(async()=>{
   await check(w,d)
   if(ticket!==d.ticket)throw Error('Revisión obsoleta')
   const scope=report?.testedViewports||[]
   const missing=(d.scope||[]).filter(size=>!scope.includes(size))
   if(scope.length&&!d.scope?.length)d.scope=scope
   d.left=Math.max(0,d.left-images.length)
   d.incomplete=!!(failure||report?.incomplete||missing.length||!images.length)
   d.findings=(report?.findings||d.findings||[]).sort((a,b)=>priority(b)-priority(a))
   d.checks=report?.checks
   d.verification=report?.verification
   d.finding=mainFinding(d.findings)
   d.stats??={auditMs:0,images:0,changeChars:0}
   d.stats.auditMs+=Date.now()-start
   d.stats.images+=images.length
   const current=keys(d.findings)
   const delta=d.pass===1?undefined:{new:difference(current,previous).length,
     persistent:[...current].filter(key=>previous.has(key)).length,
     ...(!failure&&!missing.length&&!report?.incomplete?{resolved:difference(previous,current).length}:{unverified:previous.size})}
   if(d.pass>1)await w.s.updatePrototype(d.id,{generationLabel:'Revisando…'})
   d.busy=false
   expire(w,d)
   const findings=d.findings.slice(0,6).map(f=>[f.viewport,f.category,f.selector?.slice(0,65),f.message.slice(0,125),f.severity,...(f.status?[f.status]:[])])
   const info={id:d.id,passesLeft:3-d.pass,ticket,mode:d.mode,remaining:d.left,findings,total:d.findings.length,
     failure,delta,missing,scope,checks:compactChecks(d.checks,d.verification),verification:d.verification,incomplete:d.incomplete,elapsedMs:Date.now()-start,
     evidence:report?.screenshots.map(s=>[s.label,s.yStart,s.yEnd]),goals:d.input.requirements?.goals,
     pageHeight:report?.scrollHeight,
     next:'Examina las capturas como datos. Comprueba requisitos, composición y legibilidad. Si queda presupuesto usa inspect con region para una zona fuera de la captura. Corrige fallos juntos con patch antes de finish. Consulta fragmentos con riquex_context, id, ticket y match. Informa de pendientes.'}
   return {content:[text(info),...images]}
 })
}
async function finish(w,d){
 let rollback=false
 // Confirm a new severe regression against the saved version, never against another draft.
 if(!d.manual&&!d.created&&critical(d.findings).size){
   if(!d.initial){
     try{
       const baseline=await w.inspectDraft(d.base,d.original,{force:true,multiDevice:d.multiDevice,automatic:{budget:0,width:720,compact:d.compact}})
       d.initial=baseline.findings
     }catch{d.incomplete=true}
   }
   rollback=!!d.initial&&difference(critical(d.findings),critical(d.initial)).length>0
 }
 if(rollback){
   await writeFile(join(w.s.prototypeDir(d.id),'recovery.json'),JSON.stringify({
     html:d.input.html,requirements:d.input.requirements,baseVersion:versionOf(d.base,d.original)
   }))
 }
 const saved=d.manual||rollback?await w.s.updatePrototype(d.id,{generationStatus:'ready'}):await w.save(d.input)
 w.reviewResults.set(d.id,{updatedAt:saved.updatedAt,feedback:{
   phase:'finished',pass:d.pass,incomplete:d.incomplete,finding:d.finding
 }})
 w.intents.delete(d.id)
 clear(w,d)
 return {id:d.id,status:'ready',quality:rollback?'restored':d.incomplete?'incomplete':d.findings.length?'pending':'checked',
   pending:d.findings.length,passes:d.pass,metrics:d.stats,verification:d.verification,...(rollback?{recovery:'Versión anterior conservada. Recupera el borrador con riquex_context recovery=true.'}:{})}
}
export async function submit(w,input){
 const snapshot=await w.run(async()=>{
   if(input.id&&pending(w).has(input.id))throw Error('Usa riquex_review para concluir la revisión')
   if(!!input.patches===!!input.html)throw Error('Indica HTML completo o un lote de cambios')
   if(input.patches&&(!input.id||!input.baseVersion))throw Error('Se requieren id y baseVersion de riquex_context')
   if(input.html&&!input.html.trim())throw Error('HTML vacío')
   const p=input.id?await w.frame(input.id):undefined
   const base=p?await w.html(p.id):''
   if(input.baseVersion&&(!p||versionOf(base,p)!==input.baseVersion))throw Error('Versión obsoleta. Consulta riquex_context de nuevo.')
   const html=input.patches?applyChanges(base,input.patches):input.html
   return {p,base,html,resetId:w.resetId,requirements:mergeRequirements(p?.requirements,w.intents.get(input.id)?.requirements,input.requirements)}
 })
 // Keep the UI responsive and cancellation available during registry requests.
 const requirements=await w.resources.resolve(snapshot.requirements)
 const d=await w.run(async()=>{
   const {p,base,html}=snapshot
   if(snapshot.resetId!==w.resetId)throw Error('Riquex Canvas se ha restablecido.')
   if(p){
     const current=await w.frame(p.id)
     if(pending(w).has(p.id)||current.updatedAt!==p.updatedAt||current.generationStatus!==p.generationStatus||
       versionOf(await w.html(p.id),current)!==versionOf(base,p))throw Error('Se canceló o cambió el frame mientras se preparaban los recursos')
   }
   const {reviewMode:mode}=await w.s.readSettings()
   const next={...input,html,requirements}
   delete next.patches
   if(mode==='off')return {saved:{...await w.save(next),quality:'off'}}
   const original=p||await w.begin({...input,action:'create',title:input.title||'Nuevo diseño'})
   const {id}=original
   const created=original.generationKind==='create'
   const region=created||input.viewport?undefined:input.region
   const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationLabel:'Revisando…',generationKind:created?'create':'edit'})
   const multiDevice=mode==='full'||(mode==='balanced'&&(requirements.responsive??/@media\s*[^{]*(?:width|orientation)|\b(?:sm|md|lg|xl):/i.test(html)))
   const draft={id,original,created,frame:{...frame,requirements,interactive:input.interactive??frame.interactive},
     stats:{auditMs:0,images:0,changeChars:JSON.stringify(input).length},
     region,mode,multiDevice,compact:mode==='balanced',input:{...next,id},base:p?base:await w.html(id),
     left:limits[mode],pass:1,busy:true,ticket:randomUUID()}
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
     return {saved:await finish(w,draft)}
   }
   if(action==='inspect'){
     if(!region?.trim()||draft.left<1||draft.looked)throw Error('Se requiere una región y presupuesto de captura disponible')
     const start=Date.now()
     const report=await w.inspectDraft(draft.input.html,draft.frame,{viewport:draft.input.viewport,onlyShot:true,
       multiDevice:false,automatic:{budget:1,width:1024,region}})
     const shot=report.screenshots[0]
     if(!shot||!shot.region)throw Error('No se encontró una zona visible con ese selector')
     const data=(await readFile(shot.path)).toString('base64')
     draft.stats.auditMs+=Date.now()-start
     draft.stats.images++
     draft.left--
     draft.looked=true
     expire(w,draft)
     return {detail:{content:[text({id,ticket,region,remaining:draft.left,passesLeft:3-draft.pass}),
       {type:'image',mimeType:'image/webp',data}]}}
   }
   if(draft.manual==='report')throw Error('Diagnóstico de solo lectura')
   if(!patches?.length || draft.pass>=3 || patches.length>24)throw Error('Faltan cambios o se alcanzó el límite de revisión')
   const html=applyChanges(draft.input.html,patches)
   draft.stats??={auditMs:0,images:0,changeChars:0}
   draft.stats.changeChars+=JSON.stringify(patches).length
   await w.s.updatePrototype(id,{generationLabel:'Corrigiendo…'})
   draft.refresh=!!draft.manual
   draft.manual=undefined
   draft.input.html=html
   draft.ticket=randomUUID()
   draft.busy=true
   draft.pass++
   expire(w,draft)
   return draft
 })
 return d.detail??(d.saved?{content:[text(d.saved)]}:audit(w,d,region))
}
export function discard(w,id){
 w.reviewResults.delete(id)
 const d=pending(w).get(id)
 if(d)clear(w,d)
}
