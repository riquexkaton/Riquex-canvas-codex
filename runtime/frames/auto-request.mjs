import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {mergeRequirements} from '../dependencies/requirements.mjs'

// Auto may be a question. Defer the reservation until the agent chooses
// create or edit. Keep only server-generated paths, never a user-supplied URL.
export function queueAuto(w,{files,directMode,requirements,references,submittedAt,viewport,interactive}){
 const requestId=randomUUID()
 const until=Date.now()+600000
 if(w.autoRequests.size>=16)w.autoRequests.delete(w.autoRequests.keys().next().value)
 w.autoRequests.set(requestId,{files,directMode,requirements,references,submittedAt,until,viewport,interactive})
 setTimeout(()=>w.autoRequests.delete(requestId),600000).unref()
 return requestId
}

// Direct Auto can answer a question without reserving anything. A design
// consumes its one-use request at publication, after resource resolution.
export function directRequest(w,requestId){
 const pending=w.autoRequests.get(requestId)
 if(!pending?.directMode||pending.until<Date.now())
   throw Error('Solicitud directa caducada, ajena o ya utilizada.')
 return pending
}

export async function autoIntent(w,requestId,requirements){
 const pending=w.autoRequests.get(requestId)
 if(!pending||pending.until<Date.now())throw Error('Solicitud automática caducada o ya utilizada.')
 const attachments=new Map()
 for(const {key,path,mime} of pending.files){
   const bytes=await readFile(path)
   attachments.set(key,'data:image/'+mime+';base64,'+bytes.toString('base64'))
 }
 return {submittedAt:pending.submittedAt,intent:{
   directMode:pending.directMode,references:pending.references,attachments,requirements:mergeRequirements({},pending.requirements,requirements)
 }}
}
