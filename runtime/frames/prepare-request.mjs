import * as schema from '../adapters/shared.mjs'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {requirementsFromPrompt} from '../dependencies/requirements.mjs'
import {send,sendDirect} from '../transport/result.mjs'
import {mediaId} from './media.mjs'
import {queueAuto} from './auto-request.mjs'

export async function prepareRequest(w,{kind,body}){
 const {s,refs}=w
 const b={...body}
 delete b.submittedAt
 const settings=kind==='prompt'?await s.readSettings():undefined
 const directMode=!!settings?.directMode
 const saving=!directMode&&!!settings?.saveTokens
 if(directMode&&b.intentMode==='auto'){
   if(b.viewport!=null)schema.ViewportPresetSchema.parse(b.viewport)
   if(b.interactive!=null&&typeof b.interactive!=='boolean')throw Error('Interactividad no válida')
 }
 const attachments=new Map()
 const files=[]
 const images=[]
 for(const img of b.images||[]){
   const m=/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(img.dataUrl)
   if(!m)throw Error('Imagen no compatible')
   const file=join(s.capturesDir,randomUUID()+'.'+m[1])
   await writeFile(file,Buffer.from(m[2],'base64'));images.push(file)
   if(saving||directMode){
     const key=mediaId(img.dataUrl)
     files.push({key,path:file,mime:m[1]})
     attachments.set(key,img.dataUrl)
   }
 }
 if(kind==='prompt' && !directMode && b.useCuratedReferences && !b.pinnedReferenceIds?.length && b.prompt){
   b.suggestions=(await refs.matchForPrompt({prompt:b.prompt,limit:3})).map(r=>r.id)
 }
 const suggestedRequirements=kind==='prompt'&&!directMode?requirementsFromPrompt(b.prompt):undefined
 const response=directMode?sendDirect({prompt:b.prompt,intentMode:b.intentMode,title:b.title,viewport:b.viewport,
   interactive:b.interactive,selectedPrototypeId:b.selectedPrototypeId,images,pinnedReferenceIds:b.pinnedReferenceIds,
   referenceMode:b.pinnedReferenceIds?.length?b.referenceMode:undefined}):
   send(kind==='prompt'?'Solicitud de diseño':'Impeccable',{...b,images,suggestedRequirements},{},saving)
 if(kind==='prompt'&&b.intentMode==='edit'&&b.selectedPrototypeId){
   const p=await w.begin({action:'edit',id:b.selectedPrototypeId})
   response.data.prototype=p
   response.message+=saving||directMode?'\nReserva activa. Usa selectedPrototypeId como id.':'\nLoader activo. Edita y guarda con id '+p.id+'.'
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
 if(kind==='prompt'){
   const references=b.pinnedReferenceIds?.length?b.pinnedReferenceIds:b.suggestions
   if(response.data.prototype){
     w.timings.start(response.data.prototype.id,body.submittedAt)
     w.intents.set(response.data.prototype.id,{directMode,requirements:suggestedRequirements,attachments,references})
   }else if(b.intentMode==='auto'&&(directMode||w.timings.enabled||saving&&(files.length||references?.length))){
     const requestId=queueAuto(w,{files,directMode,requirements:suggestedRequirements,references,submittedAt:body.submittedAt,
       viewport:b.viewport,interactive:b.interactive})
     response.message+=directMode?'\nSolo al crear o editar, pasa a riquex_frame el requestId '+requestId+' directamente.':
       '\nSolo si vas a crear o editar, pasa a riquex_begin el requestId '+requestId+' una vez.'
   }
   if(files.length&&(response.data.prototype||b.intentMode==='auto'))
     response.message+='\nImágenes adjuntas en orden. Si se piden dentro del diseño usa sus URL locales '+files.map(f=>f.key).join(', ')+'.'
 }
 return response
}
