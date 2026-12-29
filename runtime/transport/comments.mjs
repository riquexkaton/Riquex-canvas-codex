import * as schema from '../adapters/shared.mjs'
import {dispatchComments} from '../comments/dispatch.mjs'
import {valid} from '../workspace/files.mjs'
import {data} from './result.mjs'

export async function comments(w,{id,op,method,body:b}){
 const s=w.s
 if(method==='POST'&&id==='rollback'){
   await s.rollbackCommentDispatch(valid(op))
   return data({ok:true})
 }
 if(method==='POST'&&id==='dispatch-batch'){
   if(!Array.isArray(b.commentIds))throw Error('Indica los comentarios que quieres enviar.')
   return dispatchComments(w,b.commentIds)
 }
 if(method==='POST'&&op==='dispatch')return dispatchComments(w,[id])
 if(method==='DELETE')return data({ok:await s.deleteComment(id)})
 if(method==='GET')return data(await s.listComments())
 if(b.prototypeId)await w.frame(b.prototypeId)
 const comment=id?await s.updateComment(id,b):await s.createComment({...schema.CreateCommentInputSchema.parse(b),activeConversationId:'codex',autoDispatch:false})
 if(!comment)throw Error('El comentario ya no existe.')
 if((!id||b.reply)&&schema.canDispatchComment(comment)&&(b.autoDispatch??(await s.readSettings()).autoRun)===true){
   return dispatchComments(w,[comment.id],id?'reply':'create')
 }
 return data(id?comment:{comment})
}
