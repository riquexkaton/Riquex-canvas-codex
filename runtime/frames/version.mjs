import {createHash} from 'node:crypto'

/**
 * @typedef {{id:string, requirements?:object, width:number, height:number, viewport:string,
 *   interactive:boolean, generationStatus:string, updatedAt:string}} Frame
 * @typedef {{resetId:string, s:{workspaceDir:string}}} WorkspaceIdentity
 * @typedef {Readonly<{
 *   workspace:string, resetId:string, id:string, version:string, requirements?:object,
 *   width:number, height:number, viewport:string, interactive:boolean,
 *   status:string, updatedAt:string
 * }>} FrameSnapshot
 */

/** @param {string} html @param {Frame} p */
export const versionOf=(html,p)=>createHash('sha256').update(JSON.stringify([html,p.requirements,p.width,p.height,p.interactive])).digest('hex')

// An internal snapshot is never serialized into a panel message or persisted.
// Preserve the historical version digest for older MCP clients.
/** @param {WorkspaceIdentity} w @param {Frame} p @param {string} html @returns {FrameSnapshot} */
export function frameSnapshot(w,p,html){
 return Object.freeze({
   workspace:w.s.workspaceDir,resetId:w.resetId,id:p.id,version:versionOf(html,p),
   requirements:p.requirements&&structuredClone(p.requirements),width:p.width,height:p.height,viewport:p.viewport,
   interactive:p.interactive,status:p.generationStatus,updatedAt:p.updatedAt
 })
}

/** @param {WorkspaceIdentity} w @param {FrameSnapshot} snapshot */
export function sameWorkspace(w,snapshot){
 return w.resetId===snapshot.resetId&&w.s.workspaceDir===snapshot.workspace
}

export function matchesVersion(p,html,{baseVersion,originalHtml}){
 if(baseVersion!==undefined&&(!p||baseVersion!==versionOf(html,p)))return false
 if(originalHtml!==undefined&&originalHtml!==html)return false
 return true
}

export async function matchesSnapshot(w,snapshot,{strict=true}={}){
 if(!sameWorkspace(w,snapshot))return false
 const p=await w.frame(snapshot.id)
 return p.generationStatus===snapshot.status&&p.viewport===snapshot.viewport&&
   (!strict||p.updatedAt===snapshot.updatedAt)&&
   matchesVersion(p,await w.html(p.id),{baseVersion:snapshot.version})
}
