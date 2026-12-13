import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
test('MCP y navegador comparten el frame y validan la selección',async t=>{
 const env={...process.env,RIQUEX_PROBE_PORT:'0',RIQUEX_TEST_DIR:mkdtempSync(resolve(tmpdir(),'riquex-web-'))}
 const server=spawn(process.execPath,['server.mjs','web'],{env})
 t.after(()=>server.kill())
 const url=String((await once(server.stdout,'data'))[0]).trim()
 const client=new Client({name:'test',version:'1'})
 await client.connect(new StdioClientTransport({command:process.execPath,args:['server.mjs'],env}))
 t.after(()=>client.close())
 const tool=(args={})=>client.callTool({name:'riquex_selection',arguments:args})
 assert.equal((await client.callTool({name:'riquex_open',arguments:{}})).structuredContent.frame,'dia')
 await tool({frame:'noche'})
 assert.equal(await (await fetch(url+'/selection')).text(),'noche')
 assert.equal((await fetch(url+'/select/dia',{method:'POST',headers:{'X-Riquex':'probe',Origin:'https://example.org'}})).status,403)
 await fetch(url+'/select/dia',{method:'POST',headers:{'X-Riquex':'probe'}})
 assert.equal((await tool()).structuredContent.frame,'dia')
 assert.equal((await tool({frame:'other'})).isError,true)
})
