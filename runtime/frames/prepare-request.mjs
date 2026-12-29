import * as schema from '../adapters/shared.mjs'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {requirementsFromPrompt} from '../dependencies/requirements.mjs'
import {send} from '../transport/result.mjs'

export async function prepareRequest(w,{kind,body}){
 const {s,refs}=w
 const b={...body}
 const images=[]
 for(const img of b.images||[]){
   const m=/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(img.dataUrl)
   if(!m)throw Error('Imagen no compatible')
   const file=join(s.capturesDir,randomUUID()+'.'+m[1])
   await writeFile(file,Buffer.from(m[2],'base64'));images.push(file)
 }
 if(kind==='prompt' && b.useCuratedReferences && !b.pinnedReferenceIds?.length && b.prompt){
   b.suggestions=(await refs.matchForPrompt({prompt:b.prompt,limit:3})).map(r=>r.id)
 }
 const suggestedRequirements=kind==='prompt'?requirementsFromPrompt(b.prompt):undefined
 const response=send(kind==='prompt'?'Solicitud de diseño':'Impeccable',{...b,images,suggestedRequirements})
 if(kind==='prompt'&&b.intentMode==='edit'&&b.selectedPrototypeId){
   const p=await w.begin({action:'edit',id:b.selectedPrototypeId})
   response.data.prototype=p
   response.message+='\nLoader activo. Edita y guarda con id '+p.id+'.'
   response.rollback='api/prototypes/'+p.id+'/cancel'
 }
 if(kind==='prompt'&&b.intentMode==='create'){
   const p=await s.createPrototype(schema.CreatePrototypeInputSchema.parse({...b,title:b.title||b.prompt.slice(0,55),linkedConversationId:'codex',generationStatus:'generating',generationKind:'create'}))
   response.data.prototype=p
   response.message+='\nYa se reservó el frame. Guarda con id '+p.id+'.'
   response.rollback='api/prototypes/'+p.id+'/cancel'
 }
 if(kind==='impeccable'){
   schema.ImpeccableCommandSchema.parse(b.command)
   response.message+='\nPetición explícita de Impeccable. Aplica únicamente el comando elegido.'
 }
 if(kind==='prompt'&&response.data.prototype){
   w.intents.set(response.data.prototype.id,{requirements:suggestedRequirements,
     references:b.pinnedReferenceIds?.length?b.pinnedReferenceIds:b.suggestions})
 }
 return response
}
