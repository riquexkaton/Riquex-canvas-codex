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

test('la vía rápida conserva píxeles, glifos y altura de la imagen de referencia',async()=>{
 const {withPreview}=await import('./preview/document.mjs')
 const {staticDocument}=await import('./preview/thumbnails.mjs')
 const font=await readFile(new URL('../packages/canvas-ui/src/fonts/googlesansflex-variable-latin.woff2',import.meta.url))
 const bridge=await readFile(new URL('../packages/bridge/dist/inspector-bridge.js',import.meta.url))
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const body='<!doctype html><html><style>@font-face{font-family:Local;src:url(data:font/woff2;base64,'+
   font.toString('base64')+')}body{margin:0;font:36px/1.25 Local,serif}</style>'+
   '<img width="320" height="80" src="data:image/png;base64,'+png+'"><main>'+'Visitas '.repeat(65)+'</main>'
 assert.ok(staticDocument(body))
 for(const dynamic of ['<script>setTimeout(load,400)</script>','<div onload="run()">','<iframe></iframe>',
   '<style>body{animation:appear 2s both}</style>','<link rel="stylesheet" href="lib.css">'])assert.ok(!staticDocument(dynamic))
 const rendered=body+'<script>'+bridge+'</script></html>'
 await withPreview(rendered,async url=>{
   for(const full of [false,true]){
     const control=await workspaceThumbnail(url,420,320,full)
     let fast=false
     const candidate=await workspaceThumbnail(url,420,320,full,{staticDocument:true,onTiming:t=>{fast=t.fast}})
     assert.ok(fast)
     assert.equal(candidate.height,control.height)
     assert.ok(candidate.raw===control.raw,'el raster debe ser idéntico')
   }
 })
 await withPreview(body.replace(png,'AAAA'),url=>
   assert.rejects(workspaceThumbnail(url,420,320,false,{staticDocument:true}),/Imagen de miniatura incompleta/))
})

test('cancelar una tarjeta no elimina la solicitud de otra con el mismo contenido',async()=>{
 const {ThumbnailCache}=await import('./preview/thumbnails.mjs')
 const cache=new ThumbnailCache(),gate=Promise.withResolvers()
 let calls=0
 const capture=async signal=>{calls++;await gate.promise;signal.throwIfAborted();return {raw:'imagen'}}
 const first=cache.request('a','same',capture),second=cache.request('b','same',capture)
 cache.invalidate('a')
 gate.resolve()
 assert.deepEqual(await first,{raw:null})
 assert.deepEqual(await second,{raw:'imagen'})
 assert.equal(calls,1)
 const obsolete=cache.request('a','old',capture)
 cache.invalidate('a')
 await assert.rejects(obsolete,{name:'AbortError'})
 const interrupted=cache.request('a','interrupted',capture)
 cache.clear()
 await assert.rejects(interrupted,{name:'AbortError'})
 assert.equal(cache.size,0)
 for(let i=0;i<140;i++)await cache.request('a','k'+i,capture)
 assert.equal(cache.size,128)
 assert.equal(cache.bytes,128*6)
})

test('la caché reutiliza 100 imágenes pequeñas y acota bytes, errores y cancelaciones tardías',async()=>{
 const {ThumbnailCache}=await import('./preview/thumbnails.mjs')
 const cache=new ThumbnailCache(),small=new ThumbnailCache({maxBytes:10})
 const get=async()=>({raw:'x'.repeat(25000)})
 for(let i=0;i<100;i++)await cache.request('a','page-'+i,get)
 assert.equal(cache.size,100)
 assert.equal(cache.bytes,2500000)
 for(let i=0;i<100;i++)await cache.request('a','page-'+i,()=>assert.fail('recaptura innecesaria'))
 await small.request('a','a',async()=>({raw:'aaa'}))
 await small.request('b','b',async()=>({raw:'bbbb'}))
 await small.request('a','a',()=>assert.fail('debe promover el último acceso'))
 await small.request('c','c',async()=>({raw:'ccccc'}))
 assert.equal(small.size,2)
 assert.equal(small.bytes,8)
 assert.equal((await small.request('d','d',get)).raw.length,25000)
 await small.request('a','a',()=>assert.fail('no debe desalojar una entrada útil'))
 await small.request('e','e',async()=>({raw:null}))
 assert.equal(small.size,2)
 const late=small.request('x','x',get)
 small.clear()
 await assert.rejects(late,{name:'AbortError'})
 assert.equal(small.bytes,0)
 assert.equal(small.size,0)
})
