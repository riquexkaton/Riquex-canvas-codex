import {randomUUID} from 'node:crypto'
import {applyChanges} from '../frames/patches.mjs'
import {expandMedia} from '../frames/media.mjs'
import {pending,check,expire,claim} from './session.mjs'
import {resolvePatches} from './proposals.mjs'
import {reserveInspection,inspect} from './inspect.mjs'
import {finish} from './publish.mjs'
import {audit} from './audit.mjs'

export async function review(w,request){
 const {id,ticket,action,proposalId,region,dependencies,target}=request
 const reserved=await w.run(async()=>{
   const draft=pending(w).get(id)
   if(!draft || draft.ticket!==ticket || draft.busy)throw Error('Revisión inexistente, ocupada o caducada')
   await check(w,draft)
   const patches=expandMedia({patches:resolvePatches(draft,request)},draft.input.html,w.intents.get(id)?.attachments).patches
   if(action!=='patch'&&dependencies)throw Error('Solo patch admite dependencias')
   if(action==='finish')return claim(draft)
   if(action==='inspect')return reserveInspection(draft,region,target)
   if(action!=='patch')throw Error('Acción de revisión desconocida')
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
 if(action==='finish')return finish(w,reserved)
 if(action==='inspect')return inspect(w,reserved)
 return audit(w,reserved,region)
}
