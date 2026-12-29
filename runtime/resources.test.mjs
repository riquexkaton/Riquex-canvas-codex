import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {gzipSync} from 'node:zlib'
import {pack} from 'tar-stream'
import {ResourceStore} from './dependencies/resources.mjs'
import {fontBundle} from './dependencies/registry.mjs'
import {dependencyDocs} from './dependencies/documentation.mjs'
import {submit,review} from './review.mjs'
import {requirementsFromPrompt} from './kit.mjs'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {connectTestServer,modes} from './test-client.mjs'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'riquex-resource-tests-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
test('Context7 MCP resuelve el ID, consulta la versión y deja los casos ambiguos a Codex',async()=>{
 const calls=[]
 const request=async(url,init)=>{
   assert.equal(String(url),'https://mcp.context7.com/mcp')
   if(init.method==='GET')return new Response(null,{status:405})
   const {id,method,params}=JSON.parse(init.body)
   if(id===undefined)return new Response(null,{status:202})
   let result
   if(method==='initialize'){
     result={protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'context7',version:'1'}}
   }else{
     calls.push(params)
     const text=params.name==='query-docs'?'Browser example':
       params.arguments.libraryName==='d3'?'Context7-compatible library ID: /d3/d3':
         'Library ID: /first/example\nLibrary ID: /second/example'
     result={content:[{type:'text',text}]}
   }
   return Response.json({jsonrpc:'2.0',id,result})
 }
 const packages=[{name:'d3',version:'7.9.0',expect:'#secret'}]
 const options={apiKey:'test',request}
 assert.ok((await dependencyDocs(packages,{apiKey:''}))[0].action)
 assert.equal((await dependencyDocs(packages,options))[0].excerpt,'Browser example')
 await dependencyDocs(packages,options)
 assert.deepEqual(calls.map(c=>c.name),['resolve-library-id','query-docs'])
 assert.equal(calls[1].arguments.libraryId,'/d3/d3')
 assert.equal(calls[1].arguments.version,'7.9.0')
 assert.ok(!JSON.stringify(calls).includes('#secret'))
 assert.ok((await dependencyDocs([{name:'example'}],options))[0].action)
 assert.equal(calls.length,3)
 assert.ok((await dependencyDocs([{name:'offline'}],{apiKey:'test',request:async()=>{throw Error()}}))[0].action)
})
const folder=()=>mkdtemp(join(tmpdir(),'riquex-assets-'))
const spec={name:'demo',global:'Demo',styles:['theme.css'],expect:'output.done'}
const req={packages:[spec]}
const markup='<html><head></head><body><output></output><script>Demo.paint(document.querySelector("output"))</script></body></html>'
const result=r=>JSON.parse(r.content[0].text)
const mock=async({name='demo',license='MIT',entries={},modify=()=>{}}={})=>{
 const tar=pack()
 const manifest={name,license,version:'1.2.3',module:'index.js',scripts:{install:'throw new Error()'}}
 const files={
   'package.json':JSON.stringify(manifest),LICENSE:'Test license',
   'theme.css':'output.done {color: #000}',
   'index.js':'import {message} from "./msg.js";export function paint(el){el.textContent=message;el.className="done"}',
   'msg.js':'export const message="Riquex offline"',...entries
 }
 for(const [path,value] of Object.entries(files))tar.entry({name:'package/'+path},value)
 tar.finalize()
 const chunks=[]
 for await(const chunk of tar)chunks.push(chunk)
 const bytes=gzipSync(Buffer.concat(chunks))
 const dist={tarball:'https://registry.npmjs.org/'+name+'/-/'+name.split('/').at(-1)+'-1.2.3.tgz',
   integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')}
 modify(dist)
 const calls=[]
 return {calls,request:async(url,options)=>{
   calls.push(url)
   assert.equal(options.redirect,'error')
   return url.endsWith('.tgz')?new Response(bytes):Response.json({...manifest,dist})
 }}
}
const offline=async()=>{throw Error('Descarga inesperada')}

test('MCP empaqueta el mismo archivo local con Node y AOT',async t=>{
 const digests=new Set()
 for(const mode of modes){
   const root=await folder()
   const store=new ResourceStore(join(root,'dependencies'),await mock())
   await store.resolve(req)
   // Reuse only the archive. A different global forces esbuild to run in the server.
   const {call}=await connectTestServer(t,mode,root)
   const input={packages:[{...spec,version:'1.2.3',global:'DemoTest'}]}
   const saved=await call('riquex_dependencies',input)
   assert.match(saved.packages[0].digest,/^[a-f0-9]{64}$/)
   assert.match(store.head(saved),/Riquex offline/)
   digests.add(saved.packages[0].digest)
 }
 assert.equal(digests.size,1)
})

test('Nombres, versiones, globales y rutas inválidas se rechazan antes de consultar el registro',async()=>{
 const store=new ResourceStore(await folder(),{request:offline})
 for(const item of [{name:'https://example.org'},{name:'../demo'},{version:'latest'},{entry:'../cli.js'},{global:'document'}]){
   await assert.rejects(store.resolve({packages:[{...spec,...item}]}),e=>!e.message.includes('Descarga inesperada'))
 }
 await assert.rejects(store.resolve({packages:[spec,spec]}),/duplicada/)
 assert.deepEqual(requirementsFromPrompt('Usa Three.js y Swiper sin Anime.js').packages,[{name:'three'},{name:'swiper'}])
 assert.deepEqual(requirementsFromPrompt('Con la fuente Roboto').fonts,[{family:'Roboto',source:'fontsource'}])
})
test('Dos peticiones simultáneas descargan una sola copia, reutilizable sin red',async()=>{
 const dir=await folder(),remote=await mock()
 const store=new ResourceStore(dir,remote)
 const [a,b]=await Promise.all([store.resolve(req),store.resolve(req)])
 assert.deepEqual(a,b)
 assert.equal(a.packages[0].version,'1.2.3')
 assert.equal(remote.calls.length,2)
 assert.ok(store.head(a).includes('Test license'))
 assert.ok(store.head(a).includes('output.done'))
 const fresh=new ResourceStore(dir,{request:offline})
 assert.deepEqual(await fresh.resolve(req),a)
 assert.equal(fresh.head(a),store.head(a))
 const bundle=(await readdir(dir)).find(n=>n.endsWith('.bundle'))
 await writeFile(join(dir,bundle),'{"payload":{}}')
 assert.throws(()=>fresh.head(a),/dañado/)
 await assert.rejects(fresh.resolve(a),/Integridad/)
})
test('Rechaza otra procedencia, SHA incorrecto y licencias no admitidas',async()=>{
 for(const [config,reason] of [
   [{modify:d=>{d.tarball='https://other.example/demo.tgz'}},/dirección/],
   [{modify:d=>{d.integrity='sha512-'+'a'.repeat(86)+'=='}},/Integridad/],
   [{license:'UNLICENSED'},/Licencia/]
 ]){
   const store=new ResourceStore(await folder(),await mock(config))
   await assert.rejects(store.resolve(req),reason)
 }
})
test('Ninguna importación puede leer módulos de Node ni salir del archivo',async()=>{
 for(const source of ['import "node:fs"','import "../../runtime/main.mjs"','import "https://example.org/bad.js"']){
   const store=new ResourceStore(await folder(),await mock({entries:{'index.js':source}}))
   await assert.rejects(store.resolve(req),/externa|ausente/)
 }
 const store=new ResourceStore(await folder(),await mock({entries:{'../escape.js':'invalid'}}))
 await assert.rejects(store.resolve(req),/Entrada de paquete/)
})
test('Cuota de almacenamiento sin eliminar compilaciones de frames existentes',async()=>{
 const store=new ResourceStore(await folder(),await mock())
 const a=await store.resolve(req)
 const before=store.head(a)
 store.limit=1
 await assert.rejects(store.resolve({packages:[{...spec,global:'Other'}]}),/Límite/)
 assert.equal(store.head(a),before)
})
test('Un fallo o cancelación durante la descarga no reemplaza el diseño',async()=>{
 const w=await workspace('cancel-resources')
 const {id}=await w.save({html:'original'})
 w.resources=new ResourceStore(await folder(),{request:offline})
 await assert.rejects(submit(w,{id,html:markup,requirements:req}),/No se ha publicado/)
 assert.equal(await w.html(id),'original')
 const remote=await mock()
 const started=Promise.withResolvers(),release=Promise.withResolvers()
 w.resources=new ResourceStore(await folder(),{request:async(...args)=>{
   started.resolve()
   await release.promise
   return remote.request(...args)
 }})
 await w.begin({id,action:'edit'})
 const pending=submit(w,{id,html:markup,requirements:req})
 await started.promise
 await w.run(()=>w.begin({id,action:'cancel'}))
 release.resolve()
 await assert.rejects(pending,/canceló/)
 assert.equal(await w.html(id),'original')
})
test('El frame y la exportación usan el paquete fijado sin incluir el proveedor en el contexto',async()=>{
 const w=await workspace('integrated-resources'),dir=await folder()
 w.resources=new ResourceStore(dir,await mock())
 const first=result(await submit(w,{html:markup,requirements:req}))
 assert.deepEqual(first.findings,[])
 assert.equal(first.checks.filter(c=>c.endsWith('demo@1.2.3')).length,2)
 const {id,ticket}=first
 await review(w,{id,ticket,action:'finish'})
 w.resources=new ResourceStore(dir,{request:offline})
 const ctx=await w.context(id)
 assert.equal(ctx.html,markup)
 assert.equal(ctx.requirements.packages[0].version,'1.2.3')
 assert.ok(!JSON.stringify(ctx).includes('Test license'))
 const copy=await w.s.duplicatePrototype(id)
 assert.equal((await w.request('api/prototypes/'+copy.id+'/portable')).raw.includes('Riquex offline'),true)
 const {data}=await w.request('api/prototypes/'+id+'/export','POST')
 assert.match(await readFile(join(data.folderName,data.fileName),'utf8'),/Riquex offline/)
 const change=result(await submit(w,{id,baseVersion:ctx.baseVersion,patches:[{before:'<output>',after:'<output id="status">'}]}))
 assert.deepEqual(change.findings,[])
 await review(w,{id,ticket:change.ticket,action:'finish'})
})
test('El navegador detecta una API sin uso y una llamada sin su resultado solicitado',async()=>{
 const w=await workspace('usage')
 w.resources=new ResourceStore(await folder(),await mock())
 for(const html of ['<b>Sin uso</b>',markup.replace('document.querySelector("output")','document.createElement("output")')]){
   const r=result(await submit(w,{html,requirements:req}))
   assert.equal(r.findings.filter(f=>f[1]==='integration').length,2)
   await review(w,{id:r.id,ticket:r.ticket,action:'finish'})
 }
})
test('Revisión: repara una librería omitida en el mismo ticket con recursos ya resueltos',async()=>{
 const w=await workspace('fix-resources'),dir=await folder()
 const resolved=await new ResourceStore(dir,await mock()).resolve(req)
 w.resources=new ResourceStore(dir,{request:offline})
 const first=result(await submit(w,{html:markup,requirements:{goals:['Pintar el resultado']}}))
 const {id,ticket}=first
 assert.ok(first.total>0)
 await assert.rejects(review(w,{id,ticket,action:'patch',dependencies:req}),/sin fijar/)
 const repaired=result(await review(w,{id,ticket,action:'patch',dependencies:resolved}))
 assert.notEqual(repaired.ticket,ticket)
 assert.deepEqual(repaired.findings,[])
 assert.equal(repaired.checks.filter(c=>c.endsWith('demo@1.2.3')).length,2)
 assert.ok(repaired.delta.resolved>0)
 const draft=await w.context(id,{ticket:repaired.ticket})
 assert.equal(draft.requirements.packages[0].digest,resolved.packages[0].digest)
 assert.deepEqual(draft.requirements.goals,['Pintar el resultado'])
 assert.equal(result(await review(w,{id,ticket:repaired.ticket,action:'finish'})).quality,'checked')
 assert.match(await w.exportDocument(markup,await w.frame(id)),/Riquex offline/)
})
test('Una llamada genérica sin resultado o con un selector preexistente no basta',async()=>{
 const w=await workspace('partial-usage')
 w.resources=new ResourceStore(await folder(),await mock())
 const html=markup.replace('<output></output>','<output class="done">Riquex offline</output>')
 for(const expect of [undefined,'output.done']){
   const r=result(await submit(w,{html,requirements:{packages:[{...spec,expect}]}}))
   assert.equal(r.verification.partial,2)
   assert.equal(r.incomplete,true)
   assert.equal(result(await review(w,{id:r.id,ticket:r.ticket,action:'finish'})).quality,'incomplete')
 }
})
test('El reemplazo de la API después de usar el paquete se registra como conflicto',async()=>{
 const w=await workspace('overwritten')
 w.resources=new ResourceStore(await folder(),await mock())
 const r=result(await submit(w,{html:markup.replace('</script>',';window.Demo={}</script>'),requirements:req}))
 assert.equal(r.verification.failed,2)
 assert.ok(r.findings.every(f=>f[3].includes('sustituyó')))
 await review(w,{id:r.id,ticket:r.ticket,action:'finish'})
})
test('Fontsource fija WOFF2, reutiliza el archivo por variante y valida estilo y peso',async()=>{
 const family='Manrope',source='variable',name='@fontsource-variable/manrope'
 const base=new URL('../packages/prototype-kit/node_modules/@fontsource-variable/manrope/',import.meta.url)
 const entries={}
 for(const path of ['metadata.json','unicode.json','files/manrope-latin-wght-normal.woff2'])entries[path]=await readFile(new URL(path,base))
 const remote=await mock({name,license:'OFL-1.1',entries})
 const w=await workspace('fontsource')
 w.resources=new ResourceStore(await folder(),remote)
 const font={family,source,weight:550,subsets:['latin'],selector:'p'}
 const r=result(await submit(w,{html:'<style>p{font:550 25px Manrope}</style><p>Ñandú 123</p>',requirements:{fonts:[font]}}))
 assert.deepEqual(r.findings,[])
 assert.equal(r.checks.filter(c=>c.includes('Manrope 550')).length,2)
 await review(w,{id:r.id,ticket:r.ticket,action:'finish'})
 await assert.rejects(w.resources.resolve({fonts:[{...font,style:'italic'}]}),/Variante/)
 await assert.rejects(w.resources.resolve({fonts:[{...font,weight:900}]}),/Peso fuera/)
 assert.equal(remote.calls.length,2)
})

test('Fontsource 6 obtiene los descriptores fijos y variables de la hoja local sin importar sus reglas',async()=>{
 const bytes=await readFile(new URL('../packages/prototype-kit/node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',import.meta.url))
 for(const variable of [false,true]){
   const variant=variable?'wght':'400', file='files/manrope-latin-'+variant+'-normal.woff2'
   const spec={family:'Manrope',source:variable?'variable':'fontsource',weight:variable?650:400}
   const sheet='@font-face { font-family: "Manrope'+(variable?' Variable':'')+'"; font-style: normal; font-weight: '+
     (variable?'200 800':'400')+'; src: url(./'+file+') format(woff2); unicode-range: U+20-FF; } body{color:red}'
   const bundle=css=>fontBundle({files:new Map([[variant+'.css',Buffer.from(css)],[file,bytes]]),notice:''},spec)
   const {css}=bundle(sheet)
   assert.ok(css.includes('font-weight:'+(variable?'200 800':'400')+';'))
   assert.ok(css.includes('unicode-range:U+20-FF;src:url(data:font/woff2;base64,'))
   assert.doesNotMatch(css,/color:red|Manrope Variable/)
   assert.throws(()=>bundle(sheet.replace('Manrope','Otra')),/no coincide/)
   assert.throws(()=>bundle(sheet.replace('./files/','https:\/\/example.invalid/')),/subconjuntos/)
 }
})
