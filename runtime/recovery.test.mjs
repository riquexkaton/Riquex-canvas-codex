import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {test} from 'node:test'
test('Restauración de pestañas y edición local aislada',async()=>{
 const c=new Client({name:'test',version:'1'})
 await c.connect(new StdioClientTransport({command:process.execPath,args:['runtime/main.mjs'],env:{...process.env,RIQUEX_CODEX_DATA:mkdtempSync(join(tmpdir(),'rq-local-'))}}))
 try{
 const old=await c.readResource({uri:'ui://riquex/canvas-123456789abcdef0.html'})
 assert.ok(old.contents[0].text.includes('rq-end'))
 const call=async(name,args)=>JSON.parse((await c.callTool({name,arguments:args,_meta:{threadId:'demo'}})).content[0].text)
 const {id}=await call('riquex_frame',{title:'Test',html:'<p>Demo</p>'})
 const {url}=await call('riquex_recovery',{local:true})
 const {origin,hash}=new URL(url)
 assert.equal((await fetch(origin+'/rpc',{method:'POST'})).status,403)
 const r=await fetch(origin+'/rpc',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+hash.slice(1)},body:JSON.stringify({path:'api/prototypes/'+id,method:'PATCH',body:{title:'Nuevo'}})})
 assert.equal((await r.json()).data.title,'Nuevo')
 assert.equal((await call('riquex_context',{})).prototypes[0].title,'Nuevo')
 }finally{await c.close()}
})
