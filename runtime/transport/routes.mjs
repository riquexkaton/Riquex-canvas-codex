import {readFile,writeFile} from 'node:fs/promises'
import {UiContextPayloadSchema} from '../adapters/shared.mjs'
import {reviewPreview} from '../review/session.mjs'
import {prepareRequest} from '../frames/prepare-request.mjs'
import {json,valid} from '../workspace/files.mjs'
import {comments} from './comments.mjs'
import {frames,positions} from './frames.mjs'
import {references} from './references.mjs'
import {settings,background} from './preferences.mjs'
import {data} from './result.mjs'

const handlers=new Map([
 ['prototypes',frames],['positions',positions],['comments',comments],
 ['prompt',prepareRequest],['impeccable',prepareRequest],['references',references],
 ['settings',settings],['background',background]
])

export async function request(w,path,method='GET',b={}){
 const [,kind,id,op,filename]=path.split('/')
 if(Object.hasOwn(b,'_resetId')){
   const {_resetId,...payload}=b
   if(_resetId!==w.resetId)throw Error('Riquex Canvas se ha restablecido. Espera a que se actualice el panel.')
   b=payload
 }
 if(path==='api/reset'){
   if(method!=='POST'||b.confirm!==true)throw Error('Confirma el restablecimiento de Riquex Canvas.')
   return w.resetCanvas(w)
 }
 if(path.startsWith('preview/')){
   const draft=b.artboard && reviewPreview(w,valid(kind))
   const frame=await w.frame(kind)
   const html=draft?.html ?? await readFile(w.s.prototypeHtmlPath(kind),'utf8')
   return {raw:w.render(html,kind,draft?.requirements??frame.requirements,b.freeze)}
 }
 if(!path.startsWith('api/'))throw Error('Ruta desconocida')
 if(path==='api/state')return data({...await w.panelState(),selection:await json(w.contextFile)})
 if(path==='api/changes'){
   if(b.displayMode==='fullscreen')w.panelSeenAt=Date.now()
   return w.changes(b.revision,b.initial===true,b.catalog)
 }
 if(path==='api/ui-context'){
   await writeFile(w.contextFile,JSON.stringify(UiContextPayloadSchema.parse(b)))
   return data({ok:true})
 }
 const handle=handlers.get(kind)
 if(!handle)throw Error('Operación no disponible en Codex')
 return handle(w,{kind,id,op,filename,method,body:b})
}
