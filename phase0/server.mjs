import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {registerAppTool,registerAppResource,RESOURCE_MIME_TYPE} from '@modelcontextprotocol/ext-apps/server'
import {build} from 'esbuild'
import {createServer} from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {z} from 'zod'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const dir=process.env.RIQUEX_TEST_DIR||'.'
const file=dir+'/selection.json'
function scoped(extra){
  const id=extra._meta?.threadId
  return id ? dir+'/selection.json.'+createHash('sha256').update(id).digest('hex') : file
}
function current(path=file){return existsSync(path)?JSON.parse(readFileSync(path,'utf8')).frame:'dia'}
function select(frame,path=file){
  const tmp=path+'.'+process.pid
  writeFileSync(tmp,JSON.stringify({frame}))
  renameSync(tmp,path)
  return frame
}
const html=readFileSync('probe.html','utf8')
if(process.argv[2]==='build'){ await build({entryPoints:['client.js'],bundle:true,outfile:'ui.bundle.js',minify:true,format:'iife'}) }else if(process.argv[2]==='web'){
  const port=Number(process.env.RIQUEX_PROBE_PORT||4273)
  let host
  const web=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Frame-Options','DENY')
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)){
      res.writeHead(403).end();return
    }
    if(req.url==='/' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html);return
    }
    if(req.url==='/selection' && req.method==='GET'){
      res.end(current());return
    }
    if(req.method==='POST' && req.headers['x-riquex']==='probe' && /^\/select\/(dia|noche)$/.test(req.url)){
      res.end(select(req.url.split('/').pop()));return
    }
    res.writeHead(404).end()
  }).listen(port,'127.0.0.1',()=>{host='127.0.0.1:'+web.address().port;console.log('http://'+host)})
}else{
  const app=new McpServer({name:'riquex-probe',version:'0.1.0'})
  const uri='ui://riquex/probe-v1.html'
  const bundle=readFileSync('ui.bundle.js','utf8')
  const page=html.replace('<!--MCP--> ',()=>'<script>'+bundle.replace(/<\/script/gi,'<\\/script')+'</script>')
  const result=frame=>({content:[{type:'text',text:'Riquex · '+frame}],structuredContent:{frame}})
  registerAppResource(app,'Riquex Canvas',uri,{},async()=>({contents:[{uri,mimeType:RESOURCE_MIME_TYPE,text:page}]}))
  registerAppTool(app,'riquex_open',{title:'Riquex Canvas',description:'Abre la prueba visual de Riquex Canvas.',inputSchema:{},
    _meta:{ui:{resourceUri:uri},'openai/ui':{entrypoints:[{type:'thread'}],preferredModelDisplayMode:'fullscreen'}}},async(_,extra)=>result(current(scoped(extra))))
  app.registerTool('riquex_selection',{description:'Consulta la selección de la prueba o elige dia o noche.',inputSchema:{frame:z.enum(['dia','noche']).optional()}},async({frame},extra)=>result(frame?select(frame,scoped(extra)):current(scoped(extra))))
  await app.connect(new StdioServerTransport())
}



