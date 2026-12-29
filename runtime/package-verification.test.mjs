import {test} from 'node:test'
import assert from 'node:assert/strict'
import {acquireSharedBrowser,closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {verifyFrame} from './verify.mjs'
import {instrument} from './verification/observe.mjs'
import {checkPackages} from './verification/packages.mjs'
import {checkSwiper} from './verification/swiper.mjs'

test.after(closeCaptureBrowser)

// Tiny offline fixtures exercise the evidence collector without installing
// third-party packages. All mutations happen inside isolated Chromium pages.
const documentFor=(provider,body,script)=>'<!doctype html><html><head><script data-rq-package>'+provider+
 '</script></head><body>'+body+'<script>'+script+'</script></body></html>'
const api='window.Demo={noop(){},paint(node){node.textContent="Resultado"}}'
async function generic(body,script,expect='output'){
 const html=documentFor(api,body,script)
 const req={libraries:[],fonts:[],packages:[{name:'demo',global:'Demo',expect}]}
 return verifyFrame({preview:html,html,req,p:{width:720,height:480},exported:()=>html})
}

test('La presencia de la API sin una llamada no acredita su uso',async()=>{
 const report=await generic('<output>Ya existía</output>','')
 assert.equal(report.summary.failed,2)
 assert.deepEqual(report.passed,[])
})

test('No atribuye a la llamada un resultado mostrado o reemplazado después por la página',async()=>{
 for(const [body,script] of [
   ['<output hidden>Ya existía</output>','Demo.noop();document.querySelector("output").hidden=false'],
   ['<output></output>','Demo.paint(document.querySelector("output"));document.querySelector("output").outerHTML="<output>Otro</output>"'],
   ['<output></output>','Demo.paint(document.querySelector("output"));document.querySelector("output").textContent="Otro"']
 ]){
   const report=await generic(body,script)
   assert.equal(report.summary.partial,2)
   assert.equal(report.incomplete,true)
   assert.deepEqual(report.passed,[])
 }
})

test('Comprueba el resultado de la llamada aunque no sea la primera coincidencia',async()=>{
 const report=await generic('<output>Antes</output><output></output>','Demo.paint(document.querySelectorAll("output")[1])')
 assert.deepEqual(report.findings,[])
 assert.deepEqual(report.passed,['Player demo','HTML demo'])
})

async function inspect(packages,provider,body,script){
 const browser=await acquireSharedBrowser()
 const context=await browser.newContext({serviceWorkers:'block'})
 try{
   await context.route('**/*',route=>route.abort())
   const page=await context.newPage()
   const plan={packages,libraries:[],combinations:[]}
   await page.setContent(instrument(documentFor(provider,body,script),plan))
   const results=[]
   const record=(status,name,message)=>results.push({status,name,message})
   await checkSwiper(page,page.mainFrame(),plan,record)
   await checkPackages(page.mainFrame(),packages,record)
   return results
 }finally{await context.close()}
}

test('Los perfiles relacionan el efecto con el elemento solicitado',async()=>{
 const provider='window.anime={animate(el){el.style.opacity="0.4";return {completed:true}}}'
 const script='anime.animate(document.querySelector("#title"))'
 const body='<header><h1 id=title>Título</h1></header><p>Otro texto</p>'
 for(const [expect,status] of [['header','verified'],['p','partial'],['aside','failed']]){
   const checks=await inspect([{name:'animejs',global:'anime',expect}],provider,body,script)
   assert.equal(checks[0].status,status)
 }
})

test('Un cambio sin efecto visual y un reproductor vacío no se dan por verificados',async()=>{
 const checks=await inspect([{name:'animejs',global:'anime'},{name:'lottie-web',global:'lottie'}],
   'window.anime={animate(el){el.style.setProperty("--unused",1);return {completed:true}}};'+
   'window.lottie={loadAnimation(){return {wrapper:document.body,isLoaded:true,currentFrame:0}}}',
   '<h1>Texto</h1><svg width="100" height="100"></svg>',
   'anime.animate(document.querySelector("h1"));lottie.loadAnimation().currentFrame=1')
 assert.deepEqual(checks.map(c=>c.status),['failed','failed'])
})

test('El avance con dibujo SVG visible sí acredita el reproductor',async()=>{
 const checks=await inspect([{name:'lottie-web',global:'lottie',expect:'#player'}],
   'window.lottie={loadAnimation(){return {wrapper:document.querySelector("#player"),isLoaded:true,currentFrame:0}}}',
   '<div id=player><svg width="80" height="80"><rect height="40" width="40"/></svg></div>',
   'lottie.loadAnimation().currentFrame=1')
 assert.equal(checks[0].status,'verified')
})

test('Una API inmutable que no permite observar la llamada queda sin verificar',async()=>{
 const checks=await inspect([{name:'demo',global:'Demo',expect:'output'}],api+';Object.freeze(Demo)',
   '<output></output>','Demo.paint(document.querySelector("output"))')
 assert.equal(checks[0].status,'unverified')
})

test('Swiper necesita una transición visible en el carrusel solicitado',async()=>{
 const provider='window.Swiper=class {constructor(el){'+
   'Object.assign(this,{el,initialized:true,enabled:true,params:{speed:0},slides:el.querySelectorAll("article"),realIndex:0,activeIndex:0});'+
   'el.swiper=this;el.querySelector("button").onclick=()=>{this.activeIndex=this.realIndex=1;'+
   'if(el.dataset.change)this.slides[0].hidden=true}}isHorizontal(){return true}}'
 const body='<div id="slides"><div class="swiper-wrapper"><article>A</article><article>B</article></div>'+
   '<button id="next">Siguiente</button></div><p>Sin relación</p>'
 for(const [expect,change,status] of [['#slides',true,'verified'],['p',true,'partial'],['#slides',false,'failed']]){
   const script=(change?'slides.dataset.change="true";':'')+'new Swiper(slides)'
   const checks=await inspect([{name:'swiper',global:'Swiper',expect}],provider,body,script)
   assert.equal(checks.at(-1).status,status)
 }
})
