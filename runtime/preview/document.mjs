import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'

const files=new Map()
export async function inline(html){
 for(const name of ['tailwind-browser.js','lucide.min.js','chart.umd.min.js','inspector-bridge.js']){
   const bridge=name.startsWith('inspector')
   const tag='<script src="../../'+(bridge?'__bridge':'kit')+'/'+name+'"></script>'
   if(!html.includes(tag))continue
   if(!files.has(name))files.set(name,await readFile(new URL('../../packages/'+(bridge?'bridge':'prototype-kit')+'/dist/'+name,import.meta.url),'utf8'))
   html=html.replaceAll(tag,()=>'<script>'+files.get(name).replace(/<\/script/gi,'<\\/script')+'</script>')
 }
 return html
}
export async function withPreview(html,fn){
 const key='/'+randomUUID()
 const server=createServer((req,res)=>{
   // Chrome requests a default icon even when the frame doesn't specify one.
   if(req.url==='/favicon.ico')return res.writeHead(204).end()
   if(req.url!==key)return res.writeHead(404).end()
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 try{return await fn('http://127.0.0.1:'+server.address().port+key)}
 finally{server.close();server.closeAllConnections()}
}
