import {data,send,sendDirect} from '../transport/result.mjs'

export async function dispatchComments(w,ids,source){
 const comments=await w.s.dispatchComments(ids)
 if(!comments.length)return data({dispatched:false,reason:'No quedan comentarios pendientes para enviar.'})
 const items=comments.map(({id,prototypeId,anchorType,x,y,body,dom,replies})=>({
   id,prototypeId,anchorType,x,y,body,
   selector:dom?.selector,text:dom?.textSnippet,
   replies:replies.length?replies.map(({author,body})=>({author,body})):undefined
 }))
 const prompt='Aplica solo los comentarios enviados. Agrúpalos por frame y al guardar incluye en commentIds solo los que hayas resuelto.'
 const extra={commentIds:comments.map(c=>c.id)}
 const response=(await w.s.readSettings()).directMode?sendDirect({prompt,comments:items},extra):send(prompt,items,extra)
 response.rollback='api/comments/rollback/'+comments[0].dispatchId
 if(source)response.data=source==='reply'?comments[0]:{comment:comments[0]}
 return response
}
