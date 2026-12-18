import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createInterface} from 'node:readline'
import {modes} from './test-client.mjs'
import {serverCommand} from './server-command.mjs'
for(const mode of modes)test(mode+' · Codex descubre Riquex y lee la interfaz MCP', {timeout:45000}, async t=>{
 const env={...process.env,CODEX_HOME:mkdtempSync(resolve(tmpdir(),'riquex-codex-'))}
 const serverSpec=serverCommand(mode)
 const vars=Object.entries({...serverSpec.env,RIQUEX_CODEX_DATA:env.CODEX_HOME}).flatMap(([k,v])=>['--env',k+'='+v])
 execFileSync('codex',['mcp','add','riquex_probe',...vars,'--',serverSpec.command,...serverSpec.args],{env})
 const child=spawn('codex',['app-server'],{env,stdio:['pipe','pipe','pipe']})
 child.stderr.on('data',chunk=>process.stderr.write(chunk))
 // Close our pipe handles even when a descendant inherits them on Windows.
 t.after(()=>{
   lines.close()
   child.stdin.end()
   child.stdout.destroy()
   child.stderr.destroy()
   child.kill()
 })
 const requests=new Map()
 let seq=0
 const write=o=>child.stdin.write(JSON.stringify(o)+'\n')
 const call=(method,params)=>new Promise((ok,fail)=>{
   const id=++seq
   requests.set(id,r=>r.error?fail(Error(JSON.stringify(r.error))):ok(r.result))
   write({id,method,params})
 })
 const lines=createInterface({input:child.stdout})
 lines.on('line',l=>{
   const r=JSON.parse(l)
   requests.get(r.id)?.(r)
   requests.delete(r.id)
 })
 await call('initialize',{clientInfo:{name:'riquex_probe',version:'0.1.0'},capabilities:{experimentalApi:true}})
 write({method:'initialized'})
 const server='riquex_probe'
 const list=await call('mcpServerStatus/list',{serverName:server})
 const info=list.data.find(s=>s.name===server)
 assert.ok(info?.tools.riquex_open,info?.toolsError||'Servidor sin herramientas')
 const meta=info.tools.riquex_open._meta
 console.log(Object.keys(info.tools),meta)
 assert.equal(meta['openai/ui'].entrypoints[0].type,'thread')
 const resource=await call('mcpServer/resource/read',{server,uri:meta.ui.resourceUri})
 const page=(resource.contents??resource.result.contents)[0]
 assert.equal(page.mimeType,'text/html;profile=mcp-app')
 assert.match(page.text,/ui\/message/)
 assert.match(page.text,/<link rel="icon" href="data:image\/svg\+xml;base64,/)
 assert.equal((page.text.match(/"source":"d09GMg/g)||[]).length,6)
 assert.match(page.text,/"family":"Google Sans Flex"/); assert.match(page.text,/new FontFace\(family, bytes/)
 console.log('HTML recibido por Codex',page.text.length)
 async function start(){
   const {thread}=await call('thread/start',{ephemeral:true,cwd:process.cwd()})
   await call('mcpServerStatus/list',{serverName:server,threadId:thread.id})
   return thread.id
 }
 async function invoke(threadId,tool,args={}){
   const r=await call('mcpServer/tool/call',{server,threadId,tool,arguments:args})
   assert.ok(!r.isError,JSON.stringify(r.content).slice(0,400))
   if(tool==='riquex_frame'){
     assert.equal(r.content[1]?.mimeType,'image/webp')
     const {id,ticket}=JSON.parse(r.content[0].text)
     assert.equal(id,args.id)
     assert.ok(ticket)
     return invoke(threadId,'riquex_review',{action:'finish',id,ticket})
   }
   return r.structuredContent??JSON.parse(r.content[0].text)
 }
 const a=await start(), b=await start()
 assert.equal((await invoke(a,'riquex_recovery')).runtime,mode==='aot'?'bun-aot':'node')
 const assets=await invoke(a,'riquex_dependencies',{fonts:[{family:'Inter',weight:400}]})
 assert.equal(assets.fonts[0].family,'Inter')
 const {id,generationStatus}=await invoke(a,'riquex_begin',{action:'create',title:'Prueba'})
 assert.equal(generationStatus,'generating')
 await invoke(a,'riquex_frame',{id,html:'<h1>Uno</h1>'})
 assert.equal((await invoke(a,'riquex_open')).frames[0],id)
 assert.equal((await invoke(b,'riquex_open')).frames.length,0)
 const state=await invoke(a,'riquex_ui',{path:'api/state',method:'GET',body:{}})
 assert.equal(state.data.prototypes[0].id,id)
 assert.equal((await invoke(a,'riquex_begin',{action:'edit',id})).generationKind,'edit')
 await invoke(a,'riquex_frame',{id,html:'<h1>Dos</h1>'})
 assert.equal((await invoke(a,'riquex_context',{id})).html,'<h1>Dos</h1>')
 const ctx=await invoke(a,'riquex_context',{id,match:'Dos'})
 assert.match(ctx.kit.libraryDocs,/Context7 MCP/)
 assert.equal(ctx.snippets[0].html,'<h1>Dos</h1>')
 await invoke(a,'riquex_frame',{id,baseVersion:ctx.baseVersion,patches:[{before:'Dos',after:'Tres'}],
   requirements:{goals:['Título legible'],responsive:true}})
 const saved=await invoke(a,'riquex_context',{id})
 assert.equal(saved.html,'<h1>Tres</h1>')
 assert.equal(saved.requirements.responsive,true)
 const other=await invoke(b,'riquex_begin',{action:'create',title:'Autodetección'})
 const finished=await invoke(b,'riquex_frame',{id:other.id,html:'<details><summary>Más</summary>Contenido</details>'})
 assert.equal(finished.quality,'checked')
 assert.equal(finished.verification.verified,2)
})



