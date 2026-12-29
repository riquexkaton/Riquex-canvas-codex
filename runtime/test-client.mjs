import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {existsSync} from 'node:fs'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {binary,serverCommand} from './server-command.mjs'

export const modes=existsSync(binary)?['node','aot']:['node']

export async function connectTestServer(t,mode,root,file){
  const command=serverCommand(mode,file)
  root??=await mkdtemp(join(tmpdir(),'rq-mcp-'))
  const c=new Client({name:'test',version:'1'})
  t.after(()=>c.close())
  const env={...process.env,...command.env,RIQUEX_CODEX_DATA:root}
  delete env.CONTEXT7_API_KEY
  await c.connect(new StdioClientTransport({...command,env,cwd:root}))
  const call=async(name,args={},threadId='demo')=>{
    const r=await c.callTool({name,arguments:args,_meta:{threadId}})
    if(r.isError)throw Error(r.content[0].text)
    return r.structuredContent??JSON.parse(r.content[0].text)
  }
  return {c,call}
}
