import {VIEWPORT_DIMENSIONS} from '../adapters/shared.mjs'
import {matchesVersion} from './version.mjs'

// Both entry points perform their final check and write in the workspace queue.
// Only MCP publication may finish a generation and resolve selected comments.
export async function writeHtml(w,id,html,patch,expected={}){
 const current=await w.frame(id)
 if(expected.ready&&current.generationStatus==='generating')return null
 if(expected.baseVersion!==undefined||expected.originalHtml!==undefined){
   if(!matchesVersion(current,await w.html(id),expected))return null
 }
 w.thumbnails.invalidate(id)
 return w.s.updatePrototypeHtml(id,html,patch)
}

export async function saveFrame(w,{id,html,title,viewport,interactive,commentIds,requirements},expected){
 let p
 if(requirements)w.resources.head(requirements)
 if(id){
   const patch={generationStatus:'ready',...(requirements?{requirements}:{})}
   if(title)patch.title=title
   if(viewport)Object.assign(patch,{viewport},VIEWPORT_DIMENSIONS[viewport])
   if(interactive!==undefined)patch.interactive=interactive
   p=await writeHtml(w,id,html,patch,expected)
   if(!p)throw Error('Versión obsoleta. Consulta riquex_context de nuevo.')
 }else{
   p=await w.s.createPrototype({title:title||'Nuevo diseño',html,requirements,viewport:viewport||'desktop',interactive,linkedConversationId:'codex'})
 }
 w.intents.delete(p.id)
 if(commentIds?.length){
   const requested=new Set(commentIds)
   const ids=(await w.s.listComments()).filter(c=>c.prototypeId===p.id&&requested.has(c.id)&&
     (c.status==='in_progress'||c.status==='queued')).map(c=>c.id)
   if(ids.length)await w.s.resolveCommentsByFilter({commentIds:ids})
 }
 w.focus=p.id;w.focusVersion++
 return p
}
