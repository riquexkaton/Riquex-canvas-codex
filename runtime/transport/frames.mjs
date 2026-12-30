import * as schema from '../adapters/shared.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {manualReview} from '../review/manual.mjs'
import {discard,reviewFeedback} from '../review/session.mjs'
import {saveFormat} from '../frames/save-format.mjs'
import {valid,json,replaceFile} from '../workspace/files.mjs'
import {data,send} from './result.mjs'

export async function positions(w,{method,body:b}){
 if(method!=='PATCH')throw Error('Solicitud inválida')
 const s=w.s
 if(!Array.isArray(b.moves))throw Error('Posiciones inválidas')
 const ids=new Set()
 const moves=b.moves.map(({id,x,y})=>{
   valid(id)
   if(ids.has(id)||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Posición inválida')
   ids.add(id)
   return {id,x,y}
 })
 const failed=[]
 for(let i=0;i<moves.length;i+=8){
   await Promise.all(moves.slice(i,i+8).map(async({id,x,y})=>{
     try{if(!await s.updatePrototype(id,{x,y}))failed.push(id)}
     catch{failed.push(id)}
   }))
 }
 return data({failed})
}

export async function frames(w,{id,op,method,body:b}){
 const s=w.s
 if(op==='thumbnail' && method==='GET')return w.thumbnail(id,b.fullPage===true)
 if(method==='DELETE'){
   const ids=id?[id]:b.ids
   if(op||!Array.isArray(ids)||!ids.length)throw Error('Selecciona los frames que quieres eliminar.')
   const unique=[...new Set(ids.map(valid))]
   // Check the entire selection before removing anything, including the
   // exact spelling of ids on case-insensitive file systems.
   for(let i=0;i<unique.length;i+=8){
     await Promise.all(unique.slice(i,i+8).map(async key=>{
       const frame=await w.frame(key)
       if(frame.id!==key)throw Error('Identificador de frame inválido')
       if(frame.generationStatus==='generating')throw Error('Espera a que termine la operación del frame o cancélala.')
     }))
   }
   const result=await s.deletePrototypes(unique)
   for(const key of result.deleted){
     w.thumbnails.invalidate(key)
     discard(w,key)
     w.intents.delete(key)
     if(w.focus===key)w.focus=null
   }
   const selection=await json(w.contextFile)
   if(selection.selectedPrototypeIds?.length){
     const removed=new Set(result.deleted)
     selection.selectedPrototypeIds=selection.selectedPrototypeIds.filter(key=>!removed.has(key))
     await replaceFile(w.contextFile,JSON.stringify(selection))
   }
   return data({ok:!result.failed.length&&!result.commentsPending,...result})
 }
 if(!id)return data(method==='GET'?await s.listPrototypes():await s.createPrototype({...schema.CreatePrototypeInputSchema.parse(b),linkedConversationId:'codex',html:b.html||'<!doctype html><html><body></body></html>'}))
 // Reserve before any I/O so a later cancellation cannot overtake this request.
 if(op==='visual-review')return manualReview(w,id,{...b,_resetId:w.resetId})
 const p=await w.frame(id)
 if(op==='timings'){
   if(method==='GET')return data(w.timings.read(id))
   if(method==='POST')return data({ok:w.timings.painted(id,b,reviewFeedback(w,p))})
   throw Error('Operación no disponible')
 }
 if(op==='html'&&method==='POST')return data(await saveFormat(w,id,b))
 if(op==='html')return {raw:await w.html(id)}
 if(op==='duplicate')return data(await s.duplicatePrototype(id,b.title))
 if(op==='cancel'){
   w.intents.delete(id)
   discard(w,id)
   if(p.generationKind==='create'&&(await w.html(id)).includes('data-rq-loader="true"'))return data({ok:await s.deletePrototype(id),action:'deleted'})
   else await s.updatePrototype(id,{generationStatus:'ready'})
   return data({ok:true})
 }
 if(op==='portable')return {raw:await w.exportDocument(await w.html(id),p)}
 if(op==='export'){
   const folder=join(w.root,'exports')
   await mkdir(folder,{recursive:true})
   const fileName=id+'-'+Date.now()+'.html'
   await writeFile(join(folder,fileName),await w.exportDocument(await w.html(id),p))
   return data({ok:true,fileName,folderName:folder})
 }
 if(op==='verify-fidelity')return send('Verificar fidelidad',{...b,id})
 if(method==='PATCH'){
   const parsed=schema.CreatePrototypeInputSchema.pick({title:true,description:true,x:true,y:true,width:true,height:true,interactive:true,viewport:true}).partial().parse(b)
   const patch=Object.fromEntries(Object.entries(parsed).filter(([key])=>Object.hasOwn(b,key)))
   if(['width','height','viewport','interactive'].some(key=>key in patch))w.thumbnails.invalidate(id)
   return data(await s.updatePrototype(id,patch))
 }
 throw Error('Operación no disponible en Codex')
}
