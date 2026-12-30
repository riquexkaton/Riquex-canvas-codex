import {randomUUID} from 'node:crypto'
import {frameSnapshot,matchesSnapshot,matchesVersion} from './version.mjs'

// Rejected metadata must never reach the preview. Keep only the original
// source of one reserved frame in memory, bound to its unchanged snapshot.
const invalid='Revisa requirements. Admite hasta 6 interacciones, 8 objetivos y 12 fuentes. Usa selectores CSS y acciones válidas.'
const maxBytes=8*1024*1024

export async function keepSource(w,input){
 const {id,html,patches,retryId,requirements,...options}=input
 if(!id||!html||patches||retryId||Buffer.byteLength(html)>maxBytes||!(await w.s.readSettings()).saveTokens)
   throw Error(invalid)
 const frame=await w.frame(id)
 const base=await w.html(id)
 if(frame.generationStatus!=='generating'||!matchesVersion(frame,base,options)||
    frame.generationKind!=='create'&&!options.baseVersion)throw Error(invalid)
 const token=randomUUID()
 const snapshot=frameSnapshot(w,frame,base)
 const intent=w.intents.get(id)??{}
 intent.retry={token,snapshot,html,options,until:Date.now()+600000}
 w.intents.set(id,intent)
 setTimeout(()=>{
   const current=w.intents.get(id)
   if(current?.retry?.token===token)delete current.retry
 },600000).unref()
 throw Error(invalid+' HTML reservado 10 minutos. Repite riquex_frame solo con id, requirements corregidos y retryId '+token+'. No reenvíes HTML.')
}

export async function retrySource(w,input){
 const {id,retryId,requirements,...extra}=input
 const intent=w.intents.get(id)
 const r=intent?.retry
 if(!r||r.token!==retryId||r.until<Date.now()||!await matchesSnapshot(w,r.snapshot))
   throw Error('Reintento caducado o ajeno a la versión actual.')
 if(!requirements||Object.keys(extra).length)throw Error(invalid+' Usa solo id, retryId y requirements.')
 return {id,html:r.html,baseVersion:r.snapshot.version,...r.options,requirements}
}
