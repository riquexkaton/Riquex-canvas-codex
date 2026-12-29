import {CreatePrototypeInputSchema} from '../adapters/shared.mjs'
import {discard} from '../review/session.mjs'

export async function begin(w,{action,id,title,viewport,interactive,requirements}){
 if(action==='create'){
   const p=await w.s.createPrototype(CreatePrototypeInputSchema.parse({
     title,viewport,interactive,linkedConversationId:'codex',generationStatus:'generating',generationKind:'create'
   }))
   if(requirements)w.intents.set(p.id,{requirements})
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
 if(requirements)w.intents.set(id,{requirements})
 w.focus=id
 return p
}
