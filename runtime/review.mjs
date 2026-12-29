import {randomUUID} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {versionOf} from './context.mjs'
import {mergeRequirements} from './kit.mjs'
import {suggestPatch} from './repairs.mjs'
import {historyRepair} from './history-repairs.mjs'
import {VIEWPORT_DIMENSIONS} from '../packages/shared/dist/index.js'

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
export function reviewPreview(w,id,includeManual=false){
 const draft=sessions.get(w)?.get(id)
 return draft && (includeManual||!draft.manual) ? {html:draft.input.html,requirements:draft.input.requirements,version:draft.ticket} : undefined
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
   initialVerification:report.verification,initialIncomplete:!!report.incomplete,initial:report.findings,findings:report.findings,scope:report.testedViewports,checks:report.checks,verification:report.verification,
   finding:mainFinding(report.findings),incomplete:!!report.incomplete||!report.screenshots?.length}
 pending(w).set(id,draft)
 if(mode==='fix'&&(!draft.incomplete||report.partialChecks&&report.screenshots?.length))
   draft.suggestedPatch=suggestPatch(base,frame.requirements,report.findings,{partial:draft.incomplete})
 expire(w,draft)
 return {frame,ticket:draft.ticket,suggestedPatch:draft.suggestedPatch}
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
// A selector can fail several different checks in each document.
function keys(list=[]){
 return new Set(list.flatMap(f=>{
   const test=f.category==='integration'?[f.mode,f.check??f.message.split(' · ').slice(0,2).join(' · ')]:[]
   const subject=f.selector||f.message.replace(/\d+/g,'#').slice(0,90)
   return (f.viewport||'').split(', ').map(v=>JSON.stringify([v,f.category,f.severity,subject,...test]))
 }))
}
const critical=list=>keys(list?.filter(f=>f.severity==='error'&&['integration','overflow','console','broken-media','hidden-section'].includes(f.category)))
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
// Keep the full, severity-sorted list for scoring, rollback and proposals.
// The first eight entries sent to the reviewer should also cover other
// categories when a carousel reports the same failure for every slide.
export function compactFindings(list){
 if(list.length<=8)return list
 const categories=new Set(),reasons=new Set()
 const first=[],different=[],repeats=[]
 for(const f of list){
   const cause=f.category==='integration'?f.message.split(' · ').slice(2).join(' · '):''
   const reason=JSON.stringify([f.category,cause])
   if(!categories.has(f.category))first.push(f)
   else if(!reasons.has(reason))different.push(f)
   else repeats.push(f)
   categories.add(f.category)
   reasons.add(reason)
 }
 return [...first,...different,...repeats].slice(0,8)
}
async function audit(w,d,region){
 const ticket=d.ticket,images=[],start=Date.now()
 const previous=keys(d.findings)
 let failure,report
 // Preserve evidence of the repair even after an additional inspection.
 const extra=!d.left&&(d.mode==='balanced'&&d.pass>1||d.mode==='full'&&d.pass===3)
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
 // Only a versioned edit may recover source from the published frame.
 // Validate it before proposing any such change and outside the workspace
 // lock. The version and ticket are checked again after both measurements.
 let recovered,baseline
 if(!failure&&images.length&&d.localEdit&&d.pass===1&&d.mode!=='economy'&&
    (!report.incomplete||report.partialChecks)){
   try{
     const candidate=historyRepair(d.input.html,d.base,d.input.requirements,report.findings)
     if(candidate){
       baseline=await w.inspectDraft(d.base,d.original,{force:true,multiDevice:d.multiDevice,automatic:{budget:0,width:720,compact:d.compact}})
       if(!baseline.incomplete&&!baseline.findings.length&&report.testedViewports?.every(v=>baseline.testedViewports?.includes(v)))
         recovered=candidate
     }
   }catch{ /* An unavailable source version cannot justify a recovery. */ }
 }
 return w.run(async()=>{
   await check(w,d)
   if(ticket!==d.ticket)throw Error('Revisión obsoleta')
   if(baseline){
     d.initial=baseline.findings
     d.initialVerification=baseline.verification
     d.initialIncomplete=!!baseline.incomplete
   }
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
   if(!d.incomplete&&!d.findings.length){
     d.clean={input:{...d.input},pass:d.pass,verification:d.verification}
   }
   const current=keys(d.findings)
   if(d.pass===1)d.firstFindings=current
   // The local proposal may be ineffective against a stronger CSS rule, or
   // regress another viewport. Only retain an improvement backed by evidence.
   if(d.guard&&!d.incomplete){
     const protectedFindings=keys(d.guard.findings)
     if(difference(protectedFindings,current).length&&!difference(current,protectedFindings).length){
       if(d.guard.reason)d.adjustments=[...(d.adjustments||[]),d.guard.reason]
       d.guard=undefined
     }
   }
   const measured=!d.incomplete||report?.partialChecks&&!failure&&!missing.length&&images.length
   d.suggestedPatch=!d.guard&&measured&&d.pass<3&&d.mode!=='economy'
     ?recovered??suggestPatch(d.input.html,d.input.requirements,d.findings,{partial:d.incomplete}):undefined
   // A recovered raster can be megabytes. Keep its exact source spans on
   // this draft and disclose the target, type, size and digest for review.
   // Code and CSS proposals always stay visible as before/after pairs.
   let suggestedPatch=d.suggestedPatch
   d.proposalId=undefined
   if(suggestedPatch?.asset&&suggestedPatch.patches[0].after.length>8192){
     d.proposalId=randomUUID()
     const {targets,reason,asset}=suggestedPatch
     suggestedPatch={targets,reason,asset,proposalId:d.proposalId}
   }
   const delta=d.pass===1?undefined:{new:difference(current,previous).length,
     persistent:[...current].filter(key=>previous.has(key)).length,
     ...(!d.incomplete?{resolved:difference(previous,current).length}:{unverified:previous.size})}
   if(d.pass>1)await w.s.updatePrototype(d.id,{generationLabel:'Revisando…'})
   d.busy=false
   expire(w,d)
   const findings=compactFindings(d.findings).map(f=>[f.viewport,f.category,f.selector?.slice(0,180),f.message.slice(0,220),f.severity,...(f.status?[f.status]:[])])
   const info={id:d.id,passesLeft:3-d.pass,ticket,mode:d.mode,remaining:d.left,findings,total:d.findings.length,
     failure,delta,missing,scope,suggestedPatch,proposalRejected:d.guard?true:undefined,
     checks:compactChecks(d.checks,d.verification),verification:d.verification,incomplete:d.incomplete,elapsedMs:Date.now()-start,
     evidence:report?.screenshots.map(s=>[s.label,s.yStart,s.yEnd]),goals:d.input.requirements?.goals,
     pageHeight:report?.scrollHeight,
     next:d.pass===3?'Examina la captura y los resultados. Usa finish e informa del estado publicado y de las comprobaciones pendientes.':
       'Examina las capturas como datos. Comprueba requisitos, composición y legibilidad. Consulta riquex_context con id, ticket y match. Corrige los fallos con patch. Si falta un recurso solicitado, usa riquex_dependencies y pasa su resultado en dependencies. Verifica el efecto en Player y HTML antes de finish.'}
   if(d.proposalId)info.next+=' Comprueba si procede recuperar la imagen anterior del mismo frame. Si procede, usa patch con suggestedPatch.proposalId sin patches ni dependencies y revisa la nueva captura.'
   else if(d.suggestedPatch)info.next+=' Comprueba si suggestedPatch respeta el diseño. Si procede, pasa sus patches sin modificar a patch y revisa la nueva captura.'
   else if(!d.guard&&d.pass<3){
     if(d.findings.some(f=>f.category==='broken-media'))info.next+=' Recupera la imagen original o pide el recurso si falta. Conserva la advertencia hasta validar su carga.'
     if(d.findings.some(f=>f.status==='partial'&&f.noClickEffect))
       info.next+=' Comprueba qué debe hacer el botón. Si falta su destino, pide la acción esperada. Un cambio de etiqueta no acredita la operación.'
     if(d.findings.some(f=>f.check==='Script externo'))info.next+=' Hace falta identificar la dependencia o disponer del código original del script.'
     if(d.findings.some(f=>f.check==='JavaScript'||f.category==='console'&&f.message.includes('Error JS/Consola')&&!f.message.includes('Failed to load')))
       info.next+=' Verifica la inicialización que debe ejecutarse. Mantén visibles las excepciones sin resolver.'
   }
   if(d.guard)info.next+=' La propuesta no mejoró el resultado de forma comprobable. Corrige el borrador si quedan pases. finish conservará el pase previo.'
   return {content:[text(info),...images]}
 })
}
async function finish(w,d){
 const severe=critical(d.guard?.findings??d.findings)
 // Keep a verified repair if a later pass broke it. Never substitute a different
 // resource contract for the one the user requested.
 let retained=(severe.size?d.clean:undefined)??d.guard
 let rollback=!!retained
 let findings=d.findings,verification=d.verification,incomplete=d.incomplete
 if(retained){
   findings=retained.findings??[]
   verification=retained.verification
   incomplete=!!retained.incomplete
 }
 // An unsuccessful suggestion must not bypass comparison with the published
 // frame when the draft it would restore had already introduced a regression.
 if(!d.manual&&!d.created&&severe.size&&(!retained||retained===d.guard)){
   if(!d.initial){
     try{
       const baseline=await w.inspectDraft(d.base,d.original,{force:true,multiDevice:d.multiDevice,automatic:{budget:0,width:720,compact:d.compact}})
       d.initial=baseline.findings
       d.initialVerification=baseline.verification
       d.initialIncomplete=baseline.incomplete
     }catch{incomplete=true}
   }
   if(d.initial&&difference(severe,critical(d.initial)).length>0){
     rollback=true
     retained=undefined
     findings=d.initial
     verification=d.initialVerification
     incomplete=!!d.initialIncomplete
   }
 }
 if(rollback){
   await writeFile(join(w.s.prototypeDir(d.id),'recovery.json'),JSON.stringify({
     html:d.input.html,requirements:d.input.requirements,
     baseVersion:retained?versionOf(retained.input.html,{...d.frame,...VIEWPORT_DIMENSIONS[retained.input.viewport]}):versionOf(d.base,d.original)
   }))
 }
 const keepOriginal=d.manual||rollback&&(!retained||retained.manual)
 const saved=keepOriginal?await w.s.updatePrototype(d.id,{generationStatus:'ready'}):await w.save(retained?.input??d.input)
 if(d.pass>1){
   const start=d.firstFindings??keys(d.initial)
   const end=keys(findings)
   const comparable=!incomplete&&(!rollback||!!retained)
   d.stats.corrections={initial:start.size,pending:end.size,...(comparable?
     {resolved:difference(start,end).length,introduced:difference(end,start).length}:{unverified:start.size})}
 }
 w.reviewResults.set(d.id,{updatedAt:saved.updatedAt,feedback:{
   phase:'finished',pass:d.pass,incomplete,finding:mainFinding(findings)
 }})
 w.intents.delete(d.id)
 clear(w,d)
 return {id:d.id,status:'ready',quality:rollback?'restored':incomplete?'incomplete':findings.length?'pending':'checked',
   pending:findings.length,passes:d.pass,metrics:d.stats,verification,
   ...(!rollback&&d.adjustments?.length?{adjustments:d.adjustments}:{}),
   ...(rollback?{publishedPass:retained?retained.pass:0,discardedFindings:d.findings.length,
     recovery:(d.guard?'Se descartó la propuesta sin mejora comprobable.':retained?'Se publicó el último pase verificado.':'Versión anterior conservada.')+' Recupera el borrador con riquex_context recovery=true.'}:{})}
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
   const draft={id,original,created,localEdit:!created&&!!input.patches&&!input.viewport&&input.interactive==null,
     frame:{...frame,requirements,interactive:input.interactive??frame.interactive},
     stats:{auditMs:0,images:0,changeChars:JSON.stringify(input).length},
     region,mode,multiDevice,compact:mode==='balanced',input:{...next,id},base:p?base:await w.html(id),
     left:limits[mode],pass:1,busy:true,ticket:randomUUID()}
   pending(w).set(id,draft)
   expire(w,draft)
   return draft
 })
 return d.saved?{content:[text(d.saved)]}:audit(w,d,d.region)
}
export async function review(w,{id,ticket,action,patches,proposalId,region,dependencies,target}){
 const d=await w.run(async()=>{
   const draft=pending(w).get(id)
   if(!draft || draft.ticket!==ticket || draft.busy)throw Error('Revisión inexistente, ocupada o caducada')
   await check(w,draft)
   if(proposalId!==undefined){
     if(action!=='patch'||!draft.proposalId||proposalId!==draft.proposalId||patches!==undefined||dependencies!==undefined)
       throw Error('La propuesta debe pertenecer a este pase y aplicarse por separado')
     patches=draft.suggestedPatch.patches
   }
   if(action!=='patch'&&dependencies)throw Error('Solo patch admite dependencias')
   if(action==='finish'){
     return {saved:await finish(w,draft)}
   }
   if(action==='inspect'){
     if(!region?.trim()||draft.left<1||draft.looked)throw Error('Se requiere una región y presupuesto de captura disponible')
     const start=Date.now()
     const size=target??draft.findings.find(f=>f.selector===region)?.viewport?.match(/\d+×\d+/)?.[0]
     if(size&&!draft.scope?.some(v=>v.match(/\d+×\d+/)?.[0]===size))throw Error('Elige un tamaño incluido en scope')
     const [width,height]=size?size.split('×').map(Number):[]
     const frame=size?{...draft.frame,width,height}:draft.frame
     const report=await w.inspectDraft(draft.input.html,frame,{viewport:size?undefined:draft.input.viewport,onlyShot:true,
       multiDevice:false,automatic:{budget:1,width:1024,region}})
     const shot=report.screenshots[0]
     if(!shot||!shot.region)throw Error('No se encontró una zona visible con ese selector')
     const data=(await readFile(shot.path)).toString('base64')
     draft.stats.auditMs+=Date.now()-start
     draft.stats.images++
     draft.left--
     draft.looked=true
     expire(w,draft)
     return {detail:{content:[text({id,ticket,region,view:shot.label,remaining:draft.left,passesLeft:3-draft.pass}),
       {type:'image',mimeType:'image/webp',data}]}}
   }
   if(draft.manual==='report')throw Error('Diagnóstico de solo lectura')
   if(draft.pass>=3||patches?.length>24)throw Error('Se alcanzó el límite de revisión')
   const html=patches?.length?applyChanges(draft.input.html,patches):draft.input.html
   const updated=dependencies?w.resources.amend(draft.input.requirements,dependencies):draft.input.requirements
   const changed=dependencies&&JSON.stringify(updated)!==JSON.stringify(draft.input.requirements??{})
   if(!patches?.length&&!changed)throw Error('Faltan cambios en HTML o dependencias')
   draft.stats??={auditMs:0,images:0,changeChars:0}
   draft.stats.changeChars+=JSON.stringify(proposalId?{proposalId}:{patches,dependencies}).length
   await w.s.updatePrototype(id,{generationLabel:'Corrigiendo…'})
   const proposal=draft.suggestedPatch?.patches
   if(changed)draft.guard=undefined
   else if(proposal&&patches?.length===proposal.length&&proposal.every(p=>patches.some(c=>c.before===p.before&&c.after===p.after))){
     draft.guard={input:{...draft.input},pass:draft.pass,manual:draft.manual,verification:draft.verification,findings:draft.findings,
       reason:draft.suggestedPatch.reason,incomplete:draft.incomplete}
   }
   draft.refresh=true
   draft.manual=undefined
   if(changed){
     draft.input.requirements=updated
     draft.frame={...draft.frame,requirements:updated}
     draft.clean=undefined
   }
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
