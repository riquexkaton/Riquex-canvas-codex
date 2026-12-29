// Assembly for one MCP process. Every conversation has a separate store and
// queue. Only the resource cache, library, appearance and reset are shared.
import {join} from 'node:path'
import {homedir} from 'node:os'
import {ReferenceLibraryRegistry} from './adapters/references.mjs'
import {CanvasStore} from './adapters/storage.mjs'
import {ResourceStore} from './dependencies/resources.mjs'
import {readResetId,resetStorage} from './reset.mjs'
import {reviewing} from './review/session.mjs'
import {Workspace} from './workspace/workspace.mjs'
import {createAppearance} from './workspace/appearance.mjs'
import {hash} from './workspace/files.mjs'
import {data} from './transport/result.mjs'

const root=process.env.RIQUEX_CODEX_DATA||join(homedir(),'.riquex-canvas-codex')
const resources=new ResourceStore(join(root,'dependencies'))
const refs=new ReferenceLibraryRegistry(join(root,'references'))
const workspaces=new Map()
let resetting=false
const resetBusy='Hay otra operación en curso. Espera a que termine y vuelve a intentarlo.'
const appearance=createAppearance(root)
function canRun(){
 if(resetting)throw Error(resetBusy)
}
const services={root,refs,resources,appearance,canRun,resetCanvas}

export async function workspace(thread){
 if(!thread)throw Error('Abre Riquex desde una conversación de Codex.')
 canRun()
 const key=hash(thread)
 if(!workspaces.has(key)){
   const store=new CanvasStore(join(root,'threads',key))
   workspaces.set(key,store.init().then(async()=>{
     await appearance.ready()
     return new Workspace(store,await readResetId(root),services)
   }))
 }
 return workspaces.get(key)
}
async function resetCanvas(current){
 canRun()
 resetting=true
 try{
   const open=await Promise.all(workspaces.values())
   // The calling workspace already owns its queue. Drain the others first.
   await Promise.all(open.filter(w=>w!==current).map(w=>w.queue))
   if(open.some(reviewing))throw Error(resetBusy)
   await Promise.all([resources.queue,appearance.flush()])
   const result=await resetStorage(root)
   await appearance.reset()
   await Promise.all(open.map(w=>w.reinitialize(result.resetId)))
   return data(result)
 }catch(error){
   if(error.code)throw Error('No se pudo completar el borrado. Cierra los archivos de Riquex y comprueba los permisos antes de reintentar.')
   throw error
 }finally{resetting=false}
}
