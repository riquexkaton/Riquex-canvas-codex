import {CreatePrototypeInputSchema} from '../adapters/shared.mjs'
import {discard} from '../review/session.mjs'
import {autoIntent} from './auto-request.mjs'

export async function begin(w,{action,id,title,viewport,interactive,requirements,requestId}){
 const auto=requestId&&action!=='cancel'?await autoIntent(w,requestId,requirements):undefined
 const directMode=action!=='cancel'&&(auto?.intent.directMode??(await w.s.readSettings()).directMode)
 const start=key=>{
   if(auto)w.autoRequests.delete(requestId)
   w.intents.set(key,auto?.intent??{directMode,requirements})
   w.timings.start(key,auto?.submittedAt)
 }
 if(action==='create'){
   const p=await w.s.createPrototype(CreatePrototypeInputSchema.parse({
     title,viewport,interactive,linkedConversationId:'codex',generationStatus:'generating',generationKind:'create'
   }))
   start(p.id)
   w.focus=p.id;w.focusVersion++
   return p
 }
 const current=await w.frame(id)
 if(action==='cancel'){
   if(current.generationStatus!=='generating'){discard(w,id);return {ok:true}}
   return (await w.request('api/prototypes/'+id+'/cancel','POST')).data
 }
 if(current.generationStatus==='generating')throw Error('El frame ya tiene una operación activa')
 const p=await w.s.updatePrototype(id,{generationStatus:'generating',generationKind:'edit',generationLabel:'Editando…'})
 start(id)
 w.focus=id
 return p
}
