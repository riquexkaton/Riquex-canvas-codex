import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {historyRepair} from './repairs/history.mjs'
import {suggestPatch} from './repairs/suggest.mjs'
import {versionOf} from './context.mjs'
import {submit,review,applyChanges,startManualReview} from './review.mjs'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-recovery-test-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const page=(body,head='')=>'<!doctype html><html><head>'+head+'</head><body><p>Versión original</p>'+body+'</body></html>'
const read=r=>JSON.parse(r.content[0].text)
const apply=(w,{id,ticket,suggestedPatch})=>review(w,{id,ticket,action:'patch',patches:suggestedPatch.patches}).then(read)
const finish=(w,{id,ticket})=>review(w,{id,ticket,action:'finish'}).then(read)
const local='<h2 id="nombre">Marca</h2><script>document.getElementById("nombre").style.fontFamily="Ausente571, monospace";</script>'

test('Familia local opcional con reserva comprobada en los dos documentos. No altera un requisito',async()=>{
 const w=await workspace('local-font')
 const html=page(local)
 const first=read(await submit(w,{html}))
 assert.equal(first.verification.partial,2)
 assert.match(first.suggestedPatch.reason,/Ausente571/)
 const updated=await apply(w,first)
 assert.equal(updated.total,0)
 assert.equal(updated.verification.verified,2)
 const result=await finish(w,updated)
 assert.equal(result.quality,'checked')
 assert.deepEqual(result.adjustments,[first.suggestedPatch.reason])
 assert.match(await w.html(first.id),/new FontFace/)
 const req={goals:['Preservar la familia Ausente571']}
 const required=read(await submit(w,{html,requirements:req}))
 assert.equal(required.suggestedPatch,undefined)
 assert.equal((await finish(w,required)).quality,'incomplete')
 const visible=read(await submit(w,{html,requirements:{fonts:[{family:'Inter',selector:'#nombre',weight:700}]}}))
 assert.ok(visible.total)
 assert.doesNotMatch(visible.suggestedPatch?.reason||'',/opcional/)
 assert.notEqual((await finish(w,visible)).quality,'checked')
})
test('La petición de una tipografía sin catálogo persiste al guardar y al revisar de nuevo',async()=>{
 const w=await workspace('requested-family')
 const r=await w.request('api/prompt','POST',{prompt:'Usa la fuente Ausente571 para el nombre',intentMode:'create'})
 const {id}=r.data.prototype
 const first=read(await submit(w,{id,html:page(local)}))
 assert.equal(first.suggestedPatch,undefined)
 assert.equal((await finish(w,first)).quality,'incomplete')
 assert.equal((await w.context(id)).requirements.preserveFontFamily,true)
 const manual=await w.request('api/prototypes/'+id+'/visual-review','POST',{mode:'fix'})
 const info=JSON.parse(manual.message.split('\n')[1])
 assert.equal(info.suggestedPatch,undefined)
 assert.equal((await finish(w,info)).quality,'incomplete')
 assert.equal(await w.html(id),page(local))
})
test('Sin evidencia coincidente, con código compuesto o dependencia web no se cambia una fuente dinámica',()=>{
 const optionalLocal={target:'#nombre',family:'Ausente571',fallback:'monospace'}
 const pair=['Player','HTML'].map(mode=>({mode,optionalLocal,status:'partial'}))
 assert.equal(suggestPatch(page(local),{},pair.slice(0,1)),undefined)
 assert.equal(suggestPatch(page(local),{fonts:[{family:'Ausente571'}]},pair),undefined)
 for(const text of [local.replace(';</script>',';alert(1)</script>'),local+'<h2 id="nombre">Otra</h2>',
    local.replace('Ausente571','Otra'),local+'<style>@font-face{font-family:X}</style>',local+'<script src="foo.js"></script>'])
   assert.equal(suggestPatch(page(text),{},pair),undefined)
})
test('La revisión manual de un informe parcial sigue siendo de solo lectura, sin cambios sin patch',async()=>{
 const w=await workspace('manual-font')
 const html=page(local),p=await w.save({html})
 const report=await w.inspectDraft(html,p,{force:true,automatic:{budget:1,width:720}})
 for(const mode of ['report','fix']){
   const first=await startManualReview(w,p.id,html,mode,report)
   assert.equal(!!first.suggestedPatch,mode==='fix')
   assert.equal((await finish(w,{...first,id:p.id})).quality,'incomplete')
   assert.equal(await w.html(p.id),html)
 }
})
test('Solo se usa memoria en Player cuando el acceso local está bloqueado. Conserva las claves y los comentarios',async()=>{
 const w=await workspace('storage')
 const html=page('<button id="save">Guardar</button><script>"use strict";\n'+
   'const label="localStorage";/* localStorage */localStorage.getItem("draft");'+
   'document.getElementById("save").onclick=function(){localStorage.setItem("draft","OK");'+
   'this.innerText=localStorage.getItem("draft");localStorage.removeItem("draft")}</script>')
 const first=read(await submit(w,{html}))
 assert.deepEqual(first.suggestedPatch.targets,['localStorage'])
 const updated=await apply(w,first)
 assert.equal(updated.verification.verified,2)
 assert.equal(updated.total,0)
 assert.equal((await finish(w,updated)).quality,'checked')
 const final=await w.html(first.id)
 assert.match(final,/const label="localStorage";\/\* localStorage \*\//)
 assert.match(final,/error.name!=="SecurityError"/)
 assert.match(final,/return window.localStorage/)
})
test('No intercepta almacenamiento opaco, accesos indirectos, errores compartidos o permisos ajenos',()=>{
 const player={check:'JavaScript',status:'failed',mode:'Player',message:"Failed to read the 'localStorage' property from 'Window': sandboxed"}
 const script=code=>page('<script>'+code+'</script>')
 const code='localStorage.getItem("draft");'
 assert.ok(suggestPatch(script(code),{},[player]))
 for(const extra of ['const localStorage={}','localStorage.clear()','localStorage.getItem(name)','localStorage["setItem"]("a","b")',
  'window.localStorage.getItem("a")','const fn=localStorage.getItem','localStorage.length','function f(localStorage){}']){
   assert.equal(suggestPatch(script(code+extra),{},[player]),undefined,extra)
 }
 assert.equal(suggestPatch(script(code),{},[player,{...player,mode:'HTML'}]),undefined)
 assert.equal(suggestPatch(script(code),{},[{...player,message:'QuotaExceededError'}]),undefined)
})
test('Inicialización prematura recupera exactamente el script y solo si el destino existe una vez',async()=>{
 const w=await workspace('early')
 const script='<script>document.getElementById("total").textContent="45 USD"</script>'
 const html=page('<output id="total"></output>',script)
 const first=read(await submit(w,{html}))
 assert.deepEqual(first.suggestedPatch?.targets,['#total'])
 const updated=await apply(w,first)
 assert.equal(updated.total,0)
 assert.equal((await finish(w,updated)).quality,'checked')
 assert.ok((await w.html(first.id)).includes('</output>'+script))
 const missing=read(await submit(w,{html:page('',script)}))
 assert.equal(missing.suggestedPatch,undefined)
 assert.equal((await finish(w,missing)).quality,'pending')
})

test('Una referencia de texto desconocida conserva el diagnóstico y permite cerrar la revisión',async()=>{
 const w=await workspace('unknown-text')
 const findings=['HTML','Player'].map(mode=>({mode,check:'JavaScript',status:'failed',
   message:"Cannot set properties of null (setting 'textContent')"}))
 const doc=ref=>page('<span class="valor">Ejemplo</span>','<script>'+ref+'.textContent="Listo"</script>')
 for(const ref of ['null','window.item','document.querySelector(".valor")','document.getElementById(id)','document.querySelector("[data-info]")']){
   assert.equal(suggestPatch(doc(ref),{},findings),undefined)
 }
 const html=doc('document.querySelector(".valor")')
 const first=read(await submit(w,{html}))
 assert.ok(first.total>0)
 assert.equal(first.suggestedPatch,undefined)
 assert.equal((await finish(w,first)).quality,'pending')
 assert.equal(await w.html(first.id),html)
})

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
test('Una foto grande se propone por referencia local y solo se puede recuperar en su pase',async()=>{
 const w=await workspace('local-asset')
 const bytes=Buffer.concat([Buffer.from(image.split(',')[1],'base64'),Buffer.alloc(135000)])
 const uri='data:image/png;base64,'+bytes.toString('base64')
 const html=page('<img id="foto" alt="Foto" src="'+uri+'">')
 const p=await w.save({html})
 const first=read(await submit(w,{id:p.id,baseVersion:versionOf(html,p),patches:[
   {before:uri,after:'data:image/png;base64,AAAA'}]}))
 const {id,ticket,suggestedPatch}=first
 assert.ok(suggestedPatch?.proposalId)
 assert.equal(suggestedPatch.patches,undefined)
 assert.ok(JSON.stringify(first).length<3200)
 assert.equal(suggestedPatch.asset.bytes,bytes.length)
 assert.equal(suggestedPatch.asset.sha256,createHash('sha256').update(bytes).digest('hex'))
 const request={id,ticket,proposalId:suggestedPatch.proposalId,action:'patch'}
 for(const other of [{proposalId:'otro'},{action:'finish'},{patches:[]},{dependencies:{}}])
   await assert.rejects(review(w,{...request,...other}),/propuesta/)
 const next=read(await review(w,request))
 await assert.rejects(review(w,request),/caducada/)
 await assert.rejects(review(w,{...request,ticket:next.ticket}),/propuesta/)
 assert.equal((await finish(w,next)).quality,'checked')
 assert.equal(await w.html(id),html)
})
test('Carga la foto local del mismo elemento con un parche corto. Las fuentes externas siguen pendientes',async()=>{
 const w=await workspace('lazy-local')
 const html=page('<img id="foto" src="data:image/png;base64,AAAA" alt="Detalle" data-src="'+image+'">')
 const first=read(await submit(w,{html}))
 assert.deepEqual(first.suggestedPatch?.targets,['#foto'])
 assert.ok(!JSON.stringify(first.suggestedPatch).includes(image))
 const next=await apply(w,first)
 assert.equal(next.total,0)
 assert.equal((await finish(w,next)).quality,'checked')
 assert.ok((await w.html(first.id)).includes('alt="Detalle" src="'+image+'"'))
 const findings=[{category:'broken-media',selector:'#foto'}]
 for(const doc of [html.replace(image,'https://example.invalid/image.jpg'),html.replace(image,'data:image/svg+xml,<svg/>'),
   html.replace('data-src=','srcset='),html.replace('id="foto"','id="foto" onerror="recuperar()"'),
   html+'<script>document.querySelector("img").dataset.src=""</script>']){
   assert.equal(suggestPatch(doc,{},findings),undefined)
 }
})
test('Una imagen alternativa también dañada no supera la segunda revisión',async()=>{
 const w=await workspace('lazy-invalid')
 const html=page('<img id="foto" src="data:image/png;base64,AAAA" data-src="data:image/png;base64,'+'A'.repeat(96)+'">')
 const next=await apply(w,read(await submit(w,{html})))
 assert.equal(next.proposalRejected,true)
 assert.equal((await finish(w,next)).quality,'restored')
 assert.equal(await w.html(next.id),html)
})
const button=' onclick="document.getElementById(\'detalle\').showModal()"'
const code='document.getElementById("titulo").textContent="Alquiler por día";'
const sri=createHash('sha256').update(code).digest('base64')
const init='<p id="titulo"></p><script id="inicio">'+code+'</script>'
const broken='throw Error("Fallo de la vista")'
const external=' id="inicio" src="https://example.invalid/label.js" integrity="sha256-'+sri+'">'
const noClick='<button id="ficha" onmouseover="this.className=\'hot\'">Ver</button><dialog id="detalle">Información</dialog>'
const cases=[
 ['foto','<img id="portada" alt="Foto de portada" src="'+image+'">',image,'data:image/png;base64,AAAB'],
 ['hover',noClick.replace(' onmouseover',button+' onmouseover'),button,''],
 ['contador',noClick.replace(' onmouseover="this.className=\'hot\'"',button)+'<output id="tick">0</output><script>setInterval(()=>tick.textContent++,50)</script>',button,''],
 ['externo',init,' id="inicio">'+code,external],
 ['inicio',init,code,broken],
]
for(const [key,body,before,after] of cases)test('Restaura solo el fragmento defectuoso y conserva la edición de texto en '+key,async()=>{
 const w=await workspace('history-'+key),base=page(body),p=await w.save({html:base})
 const first=read(await submit(w,{id:p.id,baseVersion:versionOf(base,p),patches:[
   {before,after},{before:'Versión original',after:'Nueva edición'}]}))
 assert.ok(first.total)
 assert.ok(first.suggestedPatch,JSON.stringify(first.findings))
 const updated=await apply(w,first)
 assert.equal(updated.total,0)
 assert.equal(updated.delta.new,0)
 assert.equal((await finish(w,updated)).quality,'checked')
 assert.equal(await w.html(p.id),base.replace('Versión original','Nueva edición'))
})

test('No se recuperan otras imágenes, acciones ajenas, scripts distintos ni excepciones condicionales',()=>{
 const findings=['Player','HTML'].flatMap(mode=>[
   {mode,check:'JavaScript',status:'failed',message:mode+' · JavaScript · Fallo de la vista'},
   {mode,check:'Script externo',status:'failed'},
   {mode,check:'#ficha',category:'integration',selector:'#ficha',status:'partial',noClickEffect:true}
 ])
 findings.push({category:'broken-media',selector:'#portada'})
 const [photo,hover,,script,crash]=cases.map(([,s,b,a])=>({before:s,after:s.replace(b,a)}))
 for(const [base,draft,requirements] of [
   [photo.before,photo.after.replace('Foto de portada','Otro coche')],
   [photo.before,photo.after.replace('data:image/png;base64,AAAB','https://example.invalid/a.png')],
   [photo.before,photo.after+photo.after],
   [hover.before,hover.after.replace('Información','Cambiar de plan')],
   [hover.before,hover.after+'<script>document.getElementById("ficha").onclick=()=>{}</script>'],
   [hover.before.replace('document.getElementById(\'detalle\').showModal()','window.print()'),hover.after],
   [script.before,script.after.replace(sri,'otra-huella')],
   [script.before,script.after,{packages:[{name:'three'}]}],
   [script.before,script.after.replace(' integrity',' defer integrity')],
   [crash.before,crash.after.replace('throw','if(false)throw')],
   [crash.before,crash.after.replace('throw','alert();throw')],
   [crash.before.replace('textContent','innerHTML'),crash.after],
 ])assert.equal(historyRepair(page(draft),page(base),requirements,findings),undefined)
})

test('Una base con fallos, un alta nueva o un reemplazo completo no ofrecen código histórico',async()=>{
 const w=await workspace('unhealthy-source')
 const [,body,before,after]=cases[0],bad=page(body.replace(before,after))
 const p=await w.save({html:page(body+'<script>throw Error("fallo previo")</script>')})
 for(const input of [
   {id:p.id,baseVersion:versionOf(await w.html(p.id),p),patches:[{before,after}]},
   {html:bad},
   {id:p.id,html:bad}
 ]){
   const first=read(await submit(w,input))
   assert.equal(first.suggestedPatch,undefined)
   assert.match(first.next,/imagen original/)
   await finish(w,first)
 }
})
