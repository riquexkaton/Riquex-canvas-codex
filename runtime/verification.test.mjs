import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {dependencies,requirementsFromPrompt} from './kit.mjs'
import {planFor,ProbeCache,verificationKey} from './verification-plan.mjs'
import {review,submit} from './review.mjs'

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
