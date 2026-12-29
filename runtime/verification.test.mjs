import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {dispatchPanel} from './transport/panel.mjs'
import {acquireSharedBrowser,closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {dependencies,requirementsFromPrompt} from './kit.mjs'
import {planFor} from './verification/plan.mjs'
import {ProbeCache,verificationKey} from './verification/cache.mjs'
import {review,submit} from './review.mjs'
import {verifyFrame} from './verify.mjs'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'riquex-automatic-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const doc=(body,script='',css='')=>'<!doctype html><html><head><style>'+css+'</style></head><body>'+body+'<script>'+script+'</script></body></html>'
const auto={multiDevice:false,automatic:{budget:0,width:720}}
const frame={width:1200,height:780,id:'demo',interactive:true}
async function inspect(id,html,opts=auto){
 return (await workspace(id)).inspectDraft(html,frame,opts)
}
const info=response=>JSON.parse(response.content[0].text)
const plan=html=>planFor(html,dependencies(html))

test('Niveles 2 y 3 se deducen sin pruebas declaradas ni descargas',()=>{
 const p=plan(doc('<button>Ver</button>',"rqLenis();gsap.to('h1',{scrollTrigger:{},x:1});new Swiper('.view',{on:{slideChange(){}}});new THREE.Scene();mesh.rotation.x++;new Chart();anime.animate();Matter.Engine.create();new SplitType();lottie.loadAnimation()", 'body{font-family:Manrope}'))
 assert.equal(p.autoControls,true)
 assert.deepEqual(p.libraries.sort(),['ScrollTrigger','gsap','lenis'])
 assert.deepEqual(p.packages.map(item=>item.name).sort(),['animejs','chart.js','lottie-web','matter-js','split-type','swiper','three'])
 assert.deepEqual(p.combinations.sort(),['GSAP+Lenis','GSAP+Swiper','GSAP+fonts','Lenis+ScrollTrigger','Lenis+Swiper','Three+GSAP'])
 assert.equal(requirementsFromPrompt('sin lottie-web').packages,undefined)
})
test('Comentarios, ejemplos, literales y JSON no activan librerías',()=>{
 const p=plan(doc('<h1>new Swiper()</h1><script type="application/json">"gsap.to()"</script>',"/* THREE.Scene() */ const txt='new Chart()'; // rqLenis(); new Swiper()"))
 assert.deepEqual(p.libraries,[])
 assert.deepEqual(p.packages,[])
 assert.equal(p.active,false)
})
test('La caché distingue código, medidas, dependencias y estilos de los colores opacos',()=>{
 const source=doc('<p>T</p>','rqLenis()','p{color:#abc;width:30px}')
 const key=(html=source,p=frame,req={})=>verificationKey(html,p,req)
 assert.equal(key(),key(source.replace('#abc','#000000')))
 for(const change of ['#aaab','transparent','var(--p)'])assert.notEqual(key(),key(source.replace('#abc',change)))
 assert.notEqual(key(),key(source.replace('30px','13px')))
 assert.notEqual(key(),key(source.replace('rqLenis','new Lenis')))
 assert.notEqual(key(),key(source,{...frame,width:390}))
 assert.notEqual(key(),key(source,{...frame,id:'new'}))
 assert.notEqual(key(),key(source,frame,{fonts:[{family:'Inter'}]}))
 const read=source.replace('rqLenis()', 'getComputedStyle(el)')
 assert.notEqual(key(read),key(read.replace('#abc','#abc123')))
})
test('Los fallos, la cobertura parcial y los resultados caducados nunca se reutilizan',t=>{
 const cache=new ProbeCache()
 cache.set('a',{findings:[],incomplete:true})
 cache.set('b',{findings:[{}]})
 assert.equal(cache.get('a'),undefined)
 assert.equal(cache.get('b'),undefined)
 t.mock.timers.enable({apis:['Date'],now:500})
 cache.set('c',{findings:[],passed:['a']})
 cache.get('c').passed.pop()
 assert.deepEqual(cache.get('c').passed,['a'])
 t.mock.timers.tick(120001)
 assert.equal(cache.get('c'),undefined)
})
test('El motor descubre la apertura y cierre de menús y la validación nativa',async()=>{
 const html=doc('<form><input required></form><details><summary>Más</summary>Texto</details><button aria-expanded="false" aria-controls="nav" id="open">Abrir</button><aside id="nav" hidden>Enlaces</aside>',"document.querySelector('button').onclick=function(){nav.hidden=!nav.hidden;this.ariaExpanded=String(!nav.hidden)}")
 const r=await inspect('controls',html)
 assert.deepEqual(r.findings,[])
 assert.equal(r.verification.verified,6)
 assert.ok(r.checks.includes('HTML toggle #open'))
})
test('Controles con estados rotos no pasan por tener eventos registrados',async()=>{
 const r=await inspect('broken',doc('<button aria-expanded="false" aria-controls="nav">Abrir</button><aside id="nav" hidden>Menú</aside>','document.querySelector("button").onclick=function(){this.ariaExpanded="true"}'))
 assert.equal(r.verification.failed,2)
})
test('Un botón sin efecto ni estado declarado da cobertura parcial hasta finish',async()=>{
 const w=await workspace('partial')
 const first=info(await submit(w,{html:doc('<button>Ver</button>')}))
 assert.equal(first.verification.partial,2)
 assert.ok(first.incomplete)
 assert.equal(info(await review(w,{id:first.id,ticket:first.ticket,action:'finish'})).quality,'incomplete')
})
test('Sin Swiper instalado se detecta la API ausente sin contactar al registro',async()=>{
 const r=await inspect('missing',doc('<div class=swiper></div>',"new Swiper('.swiper')"))
 assert.ok(r.findings.some(f=>f.selector==='swiper'))
 assert.ok(r.verification.failed>=2)
})
test('Chart.js exige datos y dibujo, incluso sin requirements',async()=>{
 const drawing=doc('<canvas></canvas>',"new Chart(document.querySelector('canvas'),{type:'bar',options:{animation:false},data:{labels:['A','B'],datasets:[{data:[1,2]}]}})")
 const pass=await inspect('chart',drawing)
 assert.deepEqual(pass.findings,[])
 assert.equal(pass.verification.verified,2)
 const empty=await inspect('chart',drawing.replace('[1,2]','[]'))
 assert.equal(empty.verification.failed,2)
})
test('Los símbolos internos de Lenis no colisionan con constantes de la página',async()=>{
 const html=doc('<p>Con recorrido</p>','const s=rqLenis(),t=1,e=2','body{min-height:2400px}')
 const r=await inspect('lenis-scope',html)
 assert.deepEqual(r.findings,[])
 assert.ok(r.checks.includes('HTML Lenis'))
})
test('El análisis descubre varios pesos y estilos por familia sin selectores explícitos',async()=>{
 const html=doc('<p>Regular</p><strong>Negrita</strong><em>Itálica</em>','','body{font-family:Inter}strong{font-weight:750}')
 const r=await inspect('weights',html)
 assert.deepEqual(r.findings,[])
 for(const variant of ['400','750','400 italic'])assert.ok(r.checks.includes('HTML Inter '+variant))
})
test('Una fuente remota sustituida no pasa la revisión sin conexión aunque falten requisitos',async()=>{
 const html=doc('<p>Ñandú</p>','','@import url("https://example.invalid/missing.css");:root{--title:"Ficticia817"}p{font:24px var(--title),serif}')
 const req=dependencies(html)
 assert.deepEqual(req.fonts,[])
 const r=await verifyFrame({preview:html,html,req,p:frame,exported:async()=>html})
 assert.equal(r.summary.partial,2)
 assert.equal(r.incomplete,true)
 assert.ok(r.findings.every(f=>/Ficticia817 400.*sustituido por/.test(f.message)))
})
test('Detecta un script externo inaccesible aunque no declare global ni requisitos',async()=>{
 const html='<html><body><script src="https://example.invalid/library.js"></script></body></html>'
 const r=await verifyFrame({preview:html,html,req:dependencies(html),p:frame,exported:()=>html})
 for(const mode of ['Player','HTML'])assert.ok(r.findings.some(f=>f.mode===mode&&f.check==='Script externo'))
})
test('Una familia del kit en segunda posición no se exige cuando se usa la primera',async()=>{
 const html=doc('<p>Ejemplo <b>Texto</b> ☀</p>','','p{font-family:"Google Sans Flex",Inter,sans-serif}b{font-family:Manrope}')
 const r=await inspect('flex',html)
 assert.deepEqual(r.findings,[])
 assert.ok(r.checks.includes('HTML Google Sans Flex 400'))
 assert.ok(!r.checks.some(check=>check.includes('Inter')))
})
test('Un título dividido en spans conserva su requisito de fuente y detecta una sustitución en sus hijos',async()=>{
 const w=await workspace('split-title')
 const html=doc('<h1><span>Diseño</span></h1><p>Otro</p>','','body{font-family:Manrope}h1{font-weight:700}')
 const requirements={fonts:[{family:'Manrope',weight:700,selector:'h1'}]}
 const good=await w.inspectDraft(html,{...frame,requirements},auto)
 assert.deepEqual(good.findings,[])
 const bad=await w.inspectDraft(html.replace('<span>','<span style="font-family:Arial">'),{...frame,requirements},auto)
 for(const mode of ['Player','HTML'])
   assert.ok(bad.findings.some(f=>f.mode===mode&&f.selector==='h1'&&f.status==='failed'))
})
test('El requisito de título se comprueba en cada coincidencia visible y en sus palabras',async()=>{
 const w=await workspace('each-title')
 const requirements={fonts:[{family:'Inter',selector:'h2',weight:700,style:'normal'}]}
 const check=body=>w.inspectDraft(doc(body,'','h2{font:700 30px Inter,sans-serif}'),{...frame,requirements},auto)
 for(const [body,actual] of [
   ['<h2>Bien</h2><h2 style="font-family:Arial,Inter">Mal</h2>','Arial 700'],
   ['<h2>Bien</h2><h2 style="font-weight:400">Mal</h2>','Inter 400'],
   ['<h2>Bien</h2><h2 style="font-style:italic"><span>Mal</span></h2>','Inter 700 italic'],
   ['<h2>Bien <span style="font-family:Arial">Mal</span></h2>','Arial 700'],
   ['<h2>Bien</h2><h2 style="display:contents;font-family:Arial">Mal</h2>','Arial 700']
 ]){
   const r=await check(body)
   for(const mode of ['Player','HTML']){
     assert.ok(r.findings.some(f=>f.mode===mode&&f.status==='failed'&&f.check==='Inter 700'&&f.message.includes(actual)&&
       f.selector==='h2'&&f.fontTarget?.includes('h2')&&f.fontTarget!=='h2'),body)
     assert.ok(!r.checks.includes(mode+' Inter 700'),body)
   }
 }
 const good=await check('<h2>Bien <strong>marcado</strong> <em>también</em></h2><h2><span>Dos</span></h2><h2 hidden style="font-family:Arial">Oculto</h2>')
 assert.deepEqual(good.findings,[])
 const ambiguous=await check('<h2 style="font-family:Arial">Uno</h2><h2 style="font-weight:400">Dos</h2>')
 assert.equal(ambiguous.verification.failed,2)
 assert.ok(ambiguous.findings.every(f=>!f.fontTarget))
})
test('La fuente de sistema pedida admite el nombre nativo y una familia secundaria no satisface el requisito',async()=>{
 const w=await workspace('os-font')
 const requirements={fonts:[{family:'system-ui',selector:'h2'}]}
 const check=stack=>w.inspectDraft(doc('<h2>Diseño</h2>','','h2{font-family:'+stack+'}'),{...frame,requirements},auto)
 const good=await check('system-ui,sans-serif')
 assert.deepEqual(good.findings,[])
 assert.equal(good.verification.verified,2)
 const bad=await check('Inter,system-ui')
 assert.equal(bad.verification.failed,2)
})
test('Una familia aplicada por CSSOM activa el análisis aunque no haya estilos iniciales',async()=>{
 const html=doc('<p>Prueba</p>',"document.querySelector('p').style.setProperty('font-family','Ficticia817,serif')")
 const r=await inspect('style-property',html)
 assert.equal(r.verification.partial,2)
 assert.ok(r.findings.every(f=>f.message.includes('Ficticia817')))
 assert.equal(plan(doc('<p>Prueba</p>',"document.body.style.font='24px Ficticia817'")).scanFonts,true)
 assert.equal(plan(doc('<p>Prueba</p>',"document.body.style.setProperty('color','red')")).scanFonts,false)
})
test('La primera muestra no oculta otras escrituras ni una cursiva simulada',async()=>{
 const html=doc('<p>Uno</p><p>Dos Ωμεγα</p><em>Tres</em>','','body{font-family:Manrope,serif}')
 const req=dependencies(html,{fonts:[{family:'Manrope',style:'normal'}]})
 const r=await (await workspace('mixed')).inspectDraft(html,{...frame,requirements:req},auto)
 for(const mode of ['Player','HTML']){
   assert.ok(r.findings.some(f=>f.message.startsWith(mode)&&f.message.includes('Parte del texto')))
   assert.ok(r.findings.some(f=>f.message.startsWith(mode)&&f.message.includes('italic')&&f.status==='failed'))
 }
})
test('Una escritura distinta por debajo del sexto párrafo recibe prioridad dentro de la muestra',async()=>{
 const html=doc('<p>A</p><p>B</p><p>C</p><p>D</p><p>E</p><p>F</p><p>Ωμεγα</p>','','p{font:400 18px Manrope,sans-serif}')
 const requirements={fonts:[{family:'Manrope',selector:'p'}]}
 const r=await (await workspace('late-script')).inspectDraft(html,{...frame,requirements},auto)
 assert.equal(r.verification.failed,2)
 assert.ok(r.findings.every(f=>f.message.includes('Tipo sustituido')))
})
test('El desplazamiento sin rango vertical queda identificado y sin caché',async()=>{
 const r=await inspect('range',doc('<p>Sin recorrido</p>','rqLenis()'))
 assert.equal(r.verification.failed,2)
 assert.ok(r.findings.every(f=>f.message.includes('recorrido')))
})
test('Cambiar color mantiene regresión visual y reusa pruebas, revisar manualmente fuerza pruebas nuevas',async()=>{
 const html=doc('<h1>Visibilidad</h1>',"gsap.from('h1',{y:15,duration:.45})",'h1{color:#111}')
 const first=await inspect('cache',html)
 assert.deepEqual(first.findings,[])
 const second=await inspect('cache',html.replace('#111','#222'))
 assert.equal(second.verification.cached,true)
 assert.deepEqual(second.testedViewports,first.testedViewports)
 const manual=await inspect('cache',html,{multiDevice:false})
 assert.equal(manual.verification.cached,undefined)
 const regression=await inspect('cache',html.replace('#111','#fefefe'))
 assert.ok(regression.findings.some(f=>f.category==='contrast'))
 assert.equal(regression.verification.cached,undefined)
})
test('Prueba aislada de interacción en reproductor y exportación sin alterar contenido guardado',async()=>{
 const w=await workspace('isolated')
 const html=doc('<button id="go">Más</button>','go.onclick=()=>go.textContent="Menos"')
 const first=info(await submit(w,{html}))
 assert.equal(first.verification.verified,2)
 assert.equal(info(await review(w,{id:first.id,ticket:first.ticket,action:'finish'})).quality,'checked')
 assert.equal(await w.html(first.id),html)
 assert.doesNotMatch(await w.exportDocument(html,await w.frame(first.id)),/__rqTrace|data-rq-control/)
})

test('Cancelar una revisión cierra captura, Player y HTML sin detener otro panel',async t=>{
 const w=await workspace('abort-render')
 const {id}=await w.save({html:doc('<button type="button">Abrir</button>')})
 const browser=await acquireSharedBrowser()
 const separate=await browser.newContext()
 t.after(()=>separate.close())
 const other=await separate.newPage()
 await other.setContent('<p>Otra conversación</p>')

 // Observe real isolated pages without introducing artificial latency.
 const opened=Promise.withResolvers(),closed=Promise.withResolvers()
 const create=browser.newContext.bind(browser)
 let pages=0,released=0,writes=0
 t.mock.method(browser,'newContext',async options=>{
   const context=await create(options)
   context.once('page',()=>{if(++pages===3)opened.resolve()})
   context.once('close',()=>{if(++released===3)closed.resolve()})
   return context
 })
 t.mock.method(w.probes,'set',()=>{writes++})
 const post=action=>dispatchPanel(w,'api/prototypes/'+id+'/'+action,'POST',{})
 const scan=post('visual-review')
 const deadline=Promise.withResolvers()
 const timer=setTimeout(()=>deadline.reject(Error('No se liberaron las tres páginas')),8000)
 try{
   await Promise.race([deadline.promise,opened.promise,scan.then(()=>assert.fail('Faltan páginas'))])
   const rejected=assert.rejects(scan,/cancelada|reemplazada/)
   await post('cancel')
   await Promise.race([deadline.promise,Promise.all([rejected,closed.promise])])
 }finally{clearTimeout(timer)}
 assert.equal(writes,0)
 assert.equal((await w.frame(id)).generationStatus,'ready')
 assert.equal(browser.contexts().length,1)
 assert.equal(await other.locator('p').textContent(),'Otra conversación')
})
