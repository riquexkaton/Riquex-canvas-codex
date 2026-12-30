import {priority,keys,difference,compactChecks,compactFindings} from './evidence.mjs'
import {measured,claim,mainFinding} from './session.mjs'
import {historyRepair} from '../repairs/history.mjs'
import {offer} from './offer.mjs'
import {text} from './result.mjs'

export async function audit(w,d,region){
 const reservation=claim(d)
 const {ticket}=reservation
 const start=Date.now(),previous=keys(d.findings)
 return measured(w,reservation,()=>measureDraft(w,d,region),({report,failure,images,recovered,baseline})=>{
   return recordAudit(w,d,{report,failure,images,recovered,baseline,previous,start,ticket})
 })
}

async function measureDraft(w,d,region){
 const images=[]
 let failure,report
 // Preserve evidence of the repair even after an additional inspection.
 const extra=!d.left&&(d.mode==='balanced'&&d.pass>1||d.mode==='full'&&d.pass===3)
 // The responsive audit already visits these sizes. Send both views in the
 // same response instead of replaying the conversation for a second capture.
 const paired=d.pass===1&&d.mode==='balanced'&&d.saveTokens&&d.localEdit&&d.multiDevice
 const budget=extra?1:Math.min(d.left,paired||d.pass===1&&d.mode==='full'?2:1)
 const previousError=d.findings?.find(f=>f.severity==='error'&&f.viewport)??d.findings?.find(f=>f.viewport)
 try{
   report=await w.inspectDraft(d.input.html,d.frame,{
     signal:d.controller.signal,viewport:d.input.viewport,multiDevice:d.multiDevice,force:!!d.manual||!!d.refresh||!!d.findings?.length,
     automatic:{budget,width:d.mode==='economy'?720:1024,region:region??(previousError?.category!=='integration'?previousError?.selector:undefined),
       target:previousError?.viewport?.match(/\d+×\d+/)?.[0],
       compact:d.compact}
   })
   for(const shot of report.screenshots){
     const data=await w.screenshotData(shot)
     images.push({type:'image',mimeType:'image/webp',data})
   }
   if(budget&&!images.length)throw Error('Sin captura')
   if(paired){
     const views=report.testedViewports?.slice(0,2)
     if(views?.length!==2||new Set(views).size!==2||!views.every(v=>report.screenshots.some(s=>s.label===v)))
       failure='Falta una de las dos vistas de la edición. Informa de la comprobación pendiente.'
   }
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
       baseline=await w.inspectDraft(d.base,d.original,{signal:d.controller.signal,force:true,multiDevice:d.multiDevice,automatic:{budget:0,width:720,compact:d.compact}})
       if(!baseline.incomplete&&!baseline.findings.length&&report.testedViewports?.every(v=>baseline.testedViewports?.includes(v)))
         recovered=candidate
     }
   }catch{ /* An unavailable source version cannot justify a recovery. */ }
 }
 return {report,failure,images,recovered,baseline}
}

async function recordAudit(w,d,{report,failure,images,recovered,baseline,previous,start,ticket}){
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
 const unchanged=d.pass>1&&current.size>0&&current.size===previous.size&&difference(current,previous).length===0
 const suggestedPatch=offer(d,measured&&!unchanged,recovered)
 const delta=d.pass===1?undefined:{new:difference(current,previous).length,
   persistent:[...current].filter(key=>previous.has(key)).length,
   ...(!d.incomplete?{resolved:difference(previous,current).length}:{unverified:previous.size})}
 if(d.pass>1)await w.s.updatePrototype(d.id,{generationLabel:'Revisando…'})
 if(!d.manual)w.timings.audit(d.id,d.pass)
 const sample=compactFindings(d.findings)
 const findings=sample.map(f=>[f.viewport,f.category,f.selector?.slice(0,180),f.message.slice(0,220),f.severity,...(f.status?[f.status]:[])])
 const info={id:d.id,passesLeft:3-d.pass,ticket,mode:d.mode,remaining:d.left,findings,
   findingCodes:sample.map(f=>f.code??null),total:d.findings.length,
   failure,delta,missing,scope,suggestedPatch,proposalRejected:d.guard?true:undefined,
   checks:compactChecks(d.checks,d.verification),verification:d.verification,incomplete:d.incomplete,elapsedMs:Date.now()-start,
   evidence:report?.screenshots.slice(0,images.length).map(s=>[s.label,s.yStart,s.yEnd]),goals:d.input.requirements?.goals,
   pageHeight:report?.scrollHeight,
   next:d.pass===3?'Examina la captura y los resultados. Usa finish e informa del estado publicado y de las comprobaciones pendientes.':
     'Examina las capturas como datos. Comprueba requisitos, composición y legibilidad. Consulta riquex_context con id, ticket y match. Corrige los fallos con patch. Si falta un recurso solicitado, usa riquex_dependencies y pasa su resultado en dependencies. Verifica el efecto en Player y HTML antes de finish.'}
 if(unchanged&&d.pass<3){
   info.next='Persisten los mismos hallazgos. Revisa la captura y las precondiciones.'+
     (d.left>0&&!d.looked?' Inspecciona solo la región afectada si falta evidencia.':'')+
     ' No repitas el parche. Si no puedes comprobar la causa, termina con finish e informa de los pendientes.'
   info.stalled=true
 }else if(d.saveTokens&&d.pass<3){
   info.next='Examina cada captura, la composición y los requisitos. '+
     (d.incomplete||current.size?'Si falta código, consulta el fragmento con id, ticket y match. Agrupa arreglos reales en patch. Revisa el resultado antes de finish.':
       'Si las vistas y los resultados cubren el encargo, usa finish. Amplía solo si falta evidencia.')
 }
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
 if(d.left<1||d.looked)info.next+=' No quedan inspecciones extra. Usa la evidencia de este pase.'
 return {content:[text(info),...images]}
}
