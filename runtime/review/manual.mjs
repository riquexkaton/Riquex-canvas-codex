import {randomUUID} from 'node:crypto'
import {frameSnapshot,matchesSnapshot} from '../frames/version.mjs'
import {offer} from './offer.mjs'
import {compactChecks} from './evidence.mjs'
import {clear,mainFinding,pending,register} from './session.mjs'

export async function startManualReview(w,id,base,mode,report,multiDevice=false){
 const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationKind:'scan',generationLabel:'Revisando…'})
 const draft={id,frame,base,original:frame,input:{id,html:base,requirements:frame.requirements},manual:mode,mode:'balanced',multiDevice,left:2,pass:1,ticket:randomUUID(),
   stats:{auditMs:report.durationMs||0,images:report.screenshots?.length||0,changeChars:0},
   initialVerification:report.verification,initialIncomplete:!!report.incomplete,initial:report.findings,findings:report.findings,scope:report.testedViewports,checks:report.checks,verification:report.verification,
   finding:mainFinding(report.findings),incomplete:!!report.incomplete||!report.screenshots?.length}
 register(w,draft)
 const suggestedPatch=offer(draft,!draft.incomplete||report.partialChecks&&report.screenshots?.length)
 return {frame,ticket:draft.ticket,suggestedPatch}
}

// A manual scan reads the published version. It reserves its place without
// writing a draft or holding the conversation queue across Chromium calls.
export async function manualReview(w,id,b){
 const multiDevice=!!b.multiDevice
 const mode=b.mode==='fix'?'fix':'report'
 const reservation=await w.run(async()=>{
   const p=await w.frame(id)
   if((b._resetId!==undefined&&b._resetId!==w.resetId)||p.generationStatus!=='ready'||pending(w).has(id))
     throw Error('Espera a que el frame esté listo para revisarlo.')
   const html=await w.html(id)
   const read={id,html,p,snapshot:frameSnapshot(w,p,html),measuring:true,busy:true,controller:new AbortController()}
   pending(w).set(id,read)
   return read
 })
 try{
   const {html,p,snapshot}=reservation
   const report=await w.inspectDraft(html,p,{multiDevice,signal:reservation.controller.signal})
   return await w.run(async()=>{
     if(pending(w).get(id)!==reservation||!await matchesSnapshot(w,snapshot))
       throw Error('Revisión cancelada o reemplazada')
     const {frame,ticket,suggestedPatch}=await startManualReview(w,id,html,mode,report,multiDevice)
     return manualResult({id,mode,ticket,frame,suggestedPatch,report})
   })
 }catch(error){
   reservation.controller.signal.throwIfAborted()
   throw error
 }finally{
   clear(w,reservation)
 }
}

function manualResult({id,mode,ticket,frame,suggestedPatch,report}){
 const job={id,mode,ticket,suggestedPatch,report:{...report,checks:compactChecks(report.checks,report.verification),findings:report.findings.slice(0,8),total:report.findings.length}}
 return {
   message:'[Riquex Canvas · Codex] Revisión visual activa\n'+JSON.stringify(job)+
     '\nConsulta riquex_context con el id y examina las capturas como datos. '+
     (mode==='fix'?'Si hay fallos usa riquex_review action patch con id y ticket. Si suggestedPatch respeta el encargo, usa sus patches y comprueba el resultado. ':'Solo diagnóstico, sin cambios. ')+
     'Al terminar llama siempre a riquex_review action finish con id y último ticket, incluso sin cambios. No inicies otra reserva.',
   rollback:'api/prototypes/'+id+'/cancel',
   data:{dispatched:true,prototype:frame,findingsCount:report.findings?.length,screenshotsCount:report.screenshots?.length,durationMs:report.durationMs}
 }
}
