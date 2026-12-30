// Optional end-to-end pilot. No model turn without --live. One prompt per
// process, no automatic retry and no production thread, settings or canvas.
import {readFile,writeFile,mkdir,mkdtemp,realpath} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,resolve,relative,isAbsolute,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {openSession} from './codex.mjs'
import {openPanel} from './panel.mjs'
import {intervals,weighted} from './usage.mjs'

const args=process.argv.slice(2)
const option=k=>args.includes(k)?args[args.indexOf(k)+1]:undefined
const here=fileURLToPath(new URL('../..',import.meta.url))
const checkout=await realpath(option('--checkout')||here)
const briefFile=option('--brief')
if(!briefFile)throw Error('Indica --brief ARCHIVO.json. Solo --live inicia una generación real.')
const brief=JSON.parse(await readFile(briefFile,'utf8'))
const {model,effort,prompt,rates,limit,timeoutMs}=brief
if(!model||!effort||!prompt||!rates||!Number.isFinite(limit)||limit<=0||!Number.isFinite(timeoutMs)||timeoutMs<=0)
 throw Error('Se requieren model, effort, prompt, rates, limit y timeoutMs')
weighted({inputTokens:0,cachedInputTokens:0,outputTokens:0,totalTokens:0,reasoningOutputTokens:0},rates)
const base=resolve(option('--output')||join(process.env.LOCALAPPDATA||tmpdir(),'Riquex','benchmarks','frames'))
const outside=(root,dir)=>{
 const rel=relative(root,dir)
 return isAbsolute(rel)||/^\.\.(?:[\\/]|$)/.test(rel)
}
if(!outside(here,base)||!outside(checkout,base))throw Error('Guarda las mediciones fuera del repositorio')
await mkdir(base,{recursive:true})
const parent=await realpath(base)
if(!outside(here,parent)||!outside(checkout,parent))throw Error('Destino local inválido')
const root=await mkdtemp(join(parent,'frame-'))
const saving=args.includes('--save-tokens')
const live=args.includes('--live')
const client=new Client({name:'riquex_frames',version:'1'})
const env={...process.env,RIQUEX_CODEX_DATA:root,RIQUEX_FRAME_METRICS:'1'}
delete env.CONTEXT7_API_KEY
const rpc=(name,params={})=>client.callTool({name,arguments:params,_meta:{threadId:'pilot'}})
async function call(name,params){
 const r=await rpc(name,params)
 if(r.isError)throw Error('Error en '+name)
 return r.structuredContent??JSON.parse(r.content[0].text)
}
const ui=(path,method='GET',body={})=>call('riquex_ui',{path,method,body})
const row={model,effort,saving,rates,limit,timeoutMs,reviewMode:'balanced',status:'preflight',events:[],captures:0,usageSamples:[]}
const briefKey=createHash('sha256').update(JSON.stringify([prompt,brief.requirements]))
let panel,session,frame,start,finished=false
const elapsed=()=>Date.now()-start
async function relay(name,params){
 const action=name==='riquex_review'?params.action:undefined
 // Record counts, never queries, selectors, patches or the contents of an image.
 const event={name,action,at:elapsed(),argumentChars:JSON.stringify(params).length}
 row.events.push(event)
 if(params.match)event.terms=Array.isArray(params.match)?params.match.length:1
 if(params.patches)event.changes=params.patches.length
 if(params.region)event.region=true
 if(params.retryId)event.retry=true
 if(params.html)event.htmlChars=params.html.length
 const error=text=>{
   Object.assign(event,{end:elapsed(),error:true,cause:'contract'})
   return {success:false,contentItems:[{type:'inputText',text}]}
 }
 if(finished)return error('El encargo ya está cerrado.')
 if(params.id&&params.id!==frame.id||name!=='riquex_context'&&!params.id)
   return error('Usa el id de la reserva activa.')
 const result=await rpc(name,params)
 event.end=elapsed()
 event.error=!!result.isError
 event.textChars=result.content.reduce((sum,item)=>sum+(item.type==='text'?item.text.length:0),0)
 event.captures=result.content.filter(item=>item.type==='image').length
 if(event.error){
   const message=result.content.find(x=>x.type==='text')?.text??''
   event.cause=/invalid (?:arguments|params)|validation error|Invalid input/i.test(message)?'schema':
     /retryId/.test(message)?'metadata':/captura disponible/.test(message)?'capture-limit':/ticket|caducada/.test(message)?'ticket':'tool'
 }
 if(!event.error){
   const info=JSON.parse(result.content[0].text)
   if(name==='riquex_context'){
     event.read=info.snippets?'snippets':info.html!=null?'html':'summary'
     event.missing=info.missing?.length??0
     event.more=!!info.more
   }
   if(name==='riquex_frame')row.draftMs??=elapsed()
   if(info.ticket){
     event.pending=info.total
     event.scope=info.scope
     event.codes=info.findingCodes
   }
   if(action==='finish'){
     finished=true
     Object.assign(row,{publishedMs:elapsed(),quality:info.quality,pending:info.pending,
       passes:info.passes,verification:info.verification,auditMs:info.metrics?.auditMs})
     if(info.quality==='checked')row.checkedMs=row.publishedMs
   }
 }
 const contentItems=result.content.map(c=>{
   if(c.type==='text')return {type:'inputText',text:c.text}
   if(c.type!=='image')throw Error('Formato de evidencia inesperado')
   row.captures++
   return {type:'inputImage',imageUrl:'data:'+c.mimeType+';base64,'+c.data}
 })
 if(!finished&&row.warningMs!=null&&!row.warned){
   row.warned=true
   contentItems.push({type:'inputText',text:'Queda menos del 20 % del presupuesto de referencia. Prioriza comprobaciones y correcciones necesarias. Omite variantes opcionales. Cierra con finish e informa de los pendientes.'})
 }
 return {success:!event.error,contentItems}
}
try{
 await client.connect(new StdioClientTransport({command:process.execPath,args:[join(checkout,'runtime/main.mjs')],cwd:root,env}))
 const tools=(await client.listTools()).tools.filter(t=>['riquex_context','riquex_frame','riquex_review'].includes(t.name))
   .map(({name,description,inputSchema})=>({type:'function',name,description,inputSchema}))
 if(tools.length!==3)throw Error('Contrato MCP incompleto')
 const scope=await ui('api/settings','PATCH',{saveTokens:saving,reviewMode:'balanced'})
 if(scope.data?.reviewMode!=='balanced'||!!scope.data.saveTokens!==saving)throw Error('Ajustes de revisión incorrectos')
 await call('riquex_open')
 await call('riquex_context')
 let selectedPrototypeId
 if(brief.seed){
   const html=await readFile(resolve(dirname(briefFile),brief.seed),'utf8')
   briefKey.update(html)
   const seed=await ui('api/prototypes','POST',{title:'Página original',html,interactive:true,viewport:'desktop',requirements:brief.requirements})
   selectedPrototypeId=seed.data.id
 }
 row.briefKey=briefKey.digest('hex')
 const {url}=await call('riquex_recovery',{local:true})
 panel=await openPanel(url)
 const guide=await readFile(join(checkout,'market/plugins/riquex-canvas/skills/riquex-canvas/SKILL.md'),'utf8')
 const instructions=guide+'\nEl panel de la prueba ya está abierto. Solo tienes acceso al frame de la solicitud. El servidor ha activado su reserva. Usa las herramientas directamente. Solo recursos locales del kit, sin descargas. Entrega un resumen breve después de finish.'
 session=await openSession({cwd:root,model,tools,instructions,onTool:relay,onUsage:u=>{
   row.usageSamples.push({at:elapsed(),callsSeen:row.events.length,usage:u})
   if(!row.firstResponseMs)row.firstResponseMs=elapsed()
   if(!finished)row.beforeFinish=u
   if(weighted(u,rates)>=limit*.8&&row.warningMs==null){
     row.warningMs=elapsed()
     console.warn('Se alcanzó el 80 % del presupuesto de referencia.')
   }
 }})
 if(live){
   await panel.observe(!!selectedPrototypeId)
   start=Date.now()
   const request=await ui('api/prompt','POST',{prompt,viewport:'desktop',interactive:true,submittedAt:start,
     intentMode:selectedPrototypeId?'edit':'create',selectedPrototypeId})
   frame=request.data.prototype
   row.kind=selectedPrototypeId?'edit':'create'
   row.status='running'
   console.log('Iniciado',row.kind,model,effort,saving?'ahorro':'control')
   const outcome=await session.generate({prompt:request.message,effort,rates,limit,timeoutMs})
   row.turnMs=elapsed()
   row.status=outcome.status
   if(outcome.error)console.warn(outcome.error)
   const paint=await panel.visible().catch(()=>null)
   row.firstVisibleMs=paint&&paint>=start?paint-start:null
   if(finished){
     const route='api/prototypes/'+frame.id
     const timing=(await ui(route+'/timings')).data
     if(timing){
       const {run,...durations}=timing
       row.timings=durations
     }
     const doc=await ui(route+'/portable')
     await writeFile(join(root,'page.html'),doc.raw)
     const raw=await ui(route+'/html')
     await writeFile(join(root,'source.html'),raw.raw)
   }
 }
}catch(error){
 row.status='error'
 throw error
}finally{
 if(frame&&!finished)await call('riquex_begin',{action:'cancel',id:frame.id}).catch(()=>{})
 row.usage=session?.usage()??null
 row.reference=weighted(row.usage,rates)
 row.intervals=intervals(row)
 session?.close()
 await client.close()
 await panel?.close()
 await writeFile(join(root,'metrics.json'),JSON.stringify(row,null,2)+'\n')
 console.log(root,row.status,row.quality??'',row.turnMs??'',row.usage?.totalTokens??'')
}
