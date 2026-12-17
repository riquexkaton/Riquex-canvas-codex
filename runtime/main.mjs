import {submit,review} from './review.mjs'
import {devUpdate} from './dev.mjs'
import {recovery} from './recovery.mjs'
import {McpServer,ResourceTemplate} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {registerAppTool,registerAppResource,RESOURCE_MIME_TYPE} from '@modelcontextprotocol/ext-apps/server'
import {readFile} from 'node:fs/promises'
import {z} from 'zod'
import {workspace} from '../runtime/core.mjs'

import {createHash} from 'node:crypto'
const logo=await readFile(new URL('../market/plugins/riquex-canvas/assets/logo.svg',import.meta.url))
const icons=[{src:'data:image/svg+xml;base64,'+logo.toString('base64'),mimeType:'image/svg+xml',sizes:['128x128']}]
const mcp=new McpServer({name:'riquex-canvas',title:'Riquex Canvas',version:'0.3.15',icons})
const page=await readFile(new URL('./canvas.html',import.meta.url),'utf8')
const uri='ui://riquex/canvas-'+createHash('sha256').update(page).digest('hex').slice(0,16)+'.html'
const result=structuredContent=>({structuredContent,content:[{type:'text',text:JSON.stringify(structuredContent)}]})
const session=extra=>workspace(extra._meta?.threadId)
registerAppResource(mcp,'Riquex Canvas',uri,{icons},async()=>({contents:[{uri,mimeType:RESOURCE_MIME_TYPE,
 icons,text:page}]}))
// A restored tab may refer to another build of the same UI.
mcp.registerResource('Riquex compatibility',new ResourceTemplate('ui://riquex/{file}',{list:undefined}),
 {mimeType:RESOURCE_MIME_TYPE},async(requested,{file})=>{
 if(!/^canvas-[a-f0-9]{16}\.html$/.test(file))throw Error('Recurso desconocido')
 const latest=await readFile(new URL('./canvas.html',import.meta.url),'utf8')
 const current=createHash('sha256').update(latest).digest('hex').slice(0,16)
 return {contents:[{uri:requested.href,mimeType:RESOURCE_MIME_TYPE,text:file==='canvas-'+current+'.html'?latest:page}]}
})
mcp.registerTool('riquex_recovery',{description:'Diagnóstico local. Solo con autorización para abrir el modo local usa local=true. Enlace privado temporal para esta conversación.',inputSchema:{local:z.boolean().default(false)}},async({local},extra)=>{
 const w=await session(extra)
 const disk=await readFile(new URL('./canvas.html',import.meta.url),'utf8')
 return result({uri,buildChanged:disk!==page,lastPanelActivity:w.panelSeenAt||null,frames:(await w.s.listPrototypes()).length,...(local?{url:await recovery(w,disk)}:{})})
})
registerAppTool(mcp,'riquex_open',{title:'Riquex Canvas',description:'Crea una pestaña nueva. Solo si confirmaste que Riquex está cerrado en esta conversación. Si ya hay panel, reutilízalo sin llamar a esta herramienta.',inputSchema:{},
 _meta:{ui:{resourceUri:uri},'openai/ui':{entrypoints:[{type:'thread'}],preferredModelDisplayMode:'fullscreen'}}},async(_,extra)=>{
 const w=await session(extra)
 return result({frames:(await w.s.listPrototypes()).map(p=>p.id)})
})
registerAppTool(mcp,'riquex_ui',{description:'Operaciones internas del panel de Riquex.',
 _meta:{ui:{resourceUri:uri,visibility:['app']}},
 inputSchema:{path:z.string(),method:z.enum(['GET','PATCH','POST','DELETE']),body:z.record(z.string(),z.unknown())}},async({path,method,body},extra)=>{
 try{
   const w=await session(extra)
   const response=path==="api/dev-update" ? devUpdate(body)
     : method==='GET' && /^api\/prototypes\/[^/]+\/thumbnail$/.test(path)
       ? await w.request(path,method,body)
       : await w.run(()=>w.request(path,method,body))
   return {structuredContent:response,content:[{type:'text',text:'Riquex'}]}
 }catch(error){return result({error:error.message})}
})
mcp.registerTool('riquex_context',{description:'Antes de crear o editar comprueba las pestañas mcpapps. Si falta Riquex llama una vez a riquex_open. panelRecentlyActive solo indica actividad reciente. Lista frames, selección, referencias y comentarios. Incluye el HTML si se especifica el id.',inputSchema:{id:z.string().optional()}},async({id},extra)=>{
 const w=await session(extra)
 return result(await w.run(()=>w.context(id)))
})
mcp.registerTool('riquex_begin',{description:'Antes de generar HTML en el chat o modo auto, activa el loader. create con title reserva un frame. edit con id conserva el diseño. Guarda con el id devuelto en riquex_frame. Si ya hay reserva o loader activo reutiliza su id sin iniciar otro. cancel con id si abortas.',
 inputSchema:{action:z.enum(['create','edit','cancel']),id:z.string().min(1).optional(),title:z.string().trim().min(1).optional(),viewport:z.enum(['desktop','tablet','mobile']).optional(),interactive:z.boolean().optional()}},async(input,extra)=>{
 if(input.action==='create'?(!input.title||input.id):!input.id)throw Error('Usa title sin id al crear o id al editar y cancelar')
 const w=await session(extra)
 return result(await w.run(()=>w.begin(input)))
})
mcp.registerTool('riquex_frame',{description:'Guarda HTML completo en Riquex. Si devuelve ticket, revisa la captura y termina con riquex_review. Usa el id para editar un frame o completar una reserva. Antes de generar HTML llama a riquex_begin si no hay loader activo. Tailwind, Lucide y Chart.js se inyectan automáticamente. En ediciones locales usa region con un selector CSS para recortar. Indica commentIds únicamente para comentarios aplicados.',
 inputSchema:{id:z.string().optional(),title:z.string().min(1).optional(),html:z.string().min(1),region:z.string().max(200).optional(),viewport:z.enum(['desktop','tablet','mobile']).optional(),interactive:z.boolean().optional(),commentIds:z.array(z.string()).optional()}},async(input,extra)=>{
 const w=await session(extra)
 return submit(w,input)
})
mcp.registerTool('riquex_review',{description:'Completa una revisión manual o de borrador. Usa patch con fragmentos únicos y region CSS opcional para comprobar el arreglo. Llama siempre a finish con el último ticket al terminar, incluso en diagnóstico o sin cambios.',
 inputSchema:{id:z.string(),ticket:z.string(),action:z.enum(['patch','finish']),region:z.string().max(200).optional(),patches:z.array(z.object({before:z.string().min(1),after:z.string()})).min(1).max(24).optional()}},async(input,extra)=>{
 return review(await session(extra),input)
})
mcp.registerTool('riquex_reference',{description:'Actualiza metadatos de una referencia de Riquex al curarla.',inputSchema:{id:z.string().regex(/^[a-z0-9_-]+$/i),patch:z.record(z.string(),z.unknown())}},async({id,patch},extra)=>{
 const w=await session(extra)
 return result(await w.run(()=>w.request('api/references/'+id,'PATCH',patch)))
})
await mcp.connect(new StdioServerTransport())



