import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {closeCaptureBrowser,workspaceThumbnail} from '../packages/server/dist/urlExtractor.js'

test.after(closeCaptureBrowser)

test('Una WOFF2 lenta conserva los píxeles y la altura de la miniatura',async t=>{
 const font=await readFile(new URL('../packages/canvas-ui/src/fonts/googlesansflex-variable-latin.woff2',import.meta.url))
 const bridge=await readFile(new URL('../packages/bridge/dist/inspector-bridge.js',import.meta.url))
 const server=createServer((req,res)=>{
   if(req.url==='/bridge.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(bridge)
   if(req.url==='/stalled.woff2')return
   if(req.url==='/fast.woff2'||req.url==='/slow.woff2'){
     // Exceed the 1200 ms network-idle budget without using a remote service.
     const timer=setTimeout(()=>res.writeHead(200,{'Content-Type':'font/woff2'}).end(font),req.url==='/slow.woff2'?1800:0)
     res.on('close',()=>clearTimeout(timer))
     return
   }
   if(!['/fast','/slow','/fallback','/stalled','/broken'].includes(req.url))return res.writeHead(404).end()
   res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(`<!doctype html>
     <style>
       ${req.url==='/fallback'?'':'@font-face{font-family:Demo;src:url('+req.url+'.woff2);font-display:swap}'}
       body{margin:0;font:40px/48px Demo,monospace}
     </style>
     <main>${'iiiiiiii '.repeat(32)}</main>
     <script src="/bridge.js"></script>`)
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{server.close();server.closeAllConnections()})
 const capture=path=>workspaceThumbnail('http://127.0.0.1:'+server.address().port+path,420,320,true)
 const [fast,slow,fallback]=await Promise.all(['/fast','/slow','/fallback'].map(capture))
 assert.notEqual(fast.height,fallback.height)
 assert.equal(slow.height,fast.height)
 assert.ok(slow.raw===fast.raw,'La captura lenta debe coincidir con la fuente ya cargada')
 await Promise.all([
   assert.rejects(capture('/stalled'),{name:'TimeoutError'}),
   assert.rejects(capture('/broken'),/No se pudo cargar una fuente de la miniatura/)
 ])
})
