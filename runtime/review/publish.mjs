import {versionOf} from '../frames/version.mjs'
import {VIEWPORT_DIMENSIONS} from '../adapters/shared.mjs'
import {decidePublication,needsBaseline} from './decision.mjs'
import {clear,mainFinding,measured} from './session.mjs'
import {text} from './result.mjs'

export async function finish(w,reservation){
 const d=reservation.draft
 return measured(w,reservation,async()=>{
   if(!needsBaseline(d))return
   try{
     return await w.inspectDraft(d.base,d.original,{
       signal:d.controller.signal,force:true,multiDevice:d.multiDevice,automatic:{budget:0,width:720,compact:d.compact}
     })
   }catch{
     // An unavailable baseline must remain visible as incomplete coverage.
     return undefined
   }
 },async baseline=>({content:[text(await publish(w,d,decidePublication(d,baseline)))]}))
}

async function publish(w,d,decision){
 const {keepOriginal,rollback,findings,verification,incomplete,quality,corrections,source}=decision
 const retained=source==='guard'?d.guard:source==='clean'?d.clean:undefined
 if(rollback){
   await w.writeRecovery(d.id,{
     html:d.input.html,requirements:d.input.requirements,
     baseVersion:retained?versionOf(retained.input.html,{...d.frame,...VIEWPORT_DIMENSIONS[retained.input.viewport]}):versionOf(d.base,d.original)
   })
 }
 const saved=keepOriginal?await w.s.updatePrototype(d.id,{generationStatus:'ready'}):
   await w.save(retained?.input??d.input,{baseVersion:d.snapshot.version})
 if(corrections)d.stats.corrections=corrections
 if(!d.manual)w.timings.publish(d.id,quality)
 w.reviewResults.set(d.id,{updatedAt:saved.updatedAt,feedback:{
   phase:'finished',pass:d.pass,incomplete,finding:mainFinding(findings)
 }})
 w.intents.delete(d.id)
 clear(w,d)
 return {id:d.id,status:'ready',quality,decision:decision.reason,
   pending:findings.length,passes:d.pass,metrics:d.stats,verification,
   ...(!rollback&&d.adjustments?.length?{adjustments:d.adjustments}:{}),
   ...(rollback?{publishedPass:retained?retained.pass:0,discardedFindings:d.findings.length,
     recovery:(d.guard?'Se descartó la propuesta sin mejora comprobable.':retained?'Se publicó el último pase verificado.':'Versión anterior conservada.')+' Recupera el borrador con riquex_context recovery=true.'}:{})}
}
