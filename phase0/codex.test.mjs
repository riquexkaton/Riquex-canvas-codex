import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {createInterface} from 'node:readline'
test('Codex descubre Riquex y lee la interfaz MCP', {timeout:45000}, async t=>{
 const env={...process.env,CODEX_HOME:mkdtempSync(resolve(tmpdir(),'riquex-codex-'))}
 execFileSync('codex',['mcp','add','riquex_probe','--env','RIQUEX_TEST_DIR='+env.CODEX_HOME,'--',process.execPath,resolve('server.mjs')],{env})
 const child=spawn('codex',['app-server'],{env,stdio:['pipe','pipe','inherit']})
 t.after(()=>child.kill())
 const requests=new Map()
 let seq=0
 const write=o=>child.stdin.write(JSON.stringify(o)+'\n')
 const call=(method,params)=>new Promise((ok,fail)=>{
   const id=++seq
   requests.set(id,r=>r.error?fail(Error(JSON.stringify(r.error))):ok(r.result))
   write({id,method,params})
 })
 createInterface({input:child.stdout}).on('line',l=>{
   const r=JSON.parse(l); requests.get(r.id)?.(r)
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
 console.log('HTML recibido por Codex',page.text.length)
 async function start(){
   const {thread}=await call('thread/start',{ephemeral:true,cwd:process.cwd()})
   await call('mcpServerStatus/list',{serverName:server,threadId:thread.id})
   return thread.id
 }
 async function pick(threadId,frame){
   const reply=await call('mcpServer/tool/call',{server,threadId,tool:frame?'riquex_selection':'riquex_open',arguments:frame?{frame}:{}})
   return reply.structuredContent.frame
 }
 const a=await start(), b=await start()
 assert.equal(await pick(a,'noche'),'noche')
 assert.equal(await pick(b),'dia')
 assert.equal(await pick(b,'dia'),'dia')
 assert.equal(await pick(a),'noche')
 console.log('Selecciones independientes en dos hilos de Codex')
})
