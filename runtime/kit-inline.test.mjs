import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {prepare} from './kit.mjs'
import {instrument} from './verification/observe.mjs'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-kit-inline-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)

const asset=name=>readFileSync(new URL('../packages/prototype-kit/dist/'+name+'.min.js',import.meta.url),'utf8')
const gsap=asset('gsap'),trigger=asset('ScrollTrigger'),lenis=asset('lenis')
const script=code=>'<script>'+code+'</script>'
const wrapped=code=>script('(function(){\n'+code+'\n})();')
const doc=body=>'<!doctype html><html><head><meta charset="utf-8"></head><body>'+body+'</body></html>'
const copies=(html,code)=>html.split(code.trim()).length-1

test('Las distribuciones incrustadas se preparan una sola vez antes del código de la página en Player y HTML',async()=>{
 const w=await workspace('kit-inline')
 const requirements={libraries:['gsap','ScrollTrigger'],motionTarget:'h1'}
 const app=script('window.primerTitulo="Portada"')
 const html=doc(app+wrapped(gsap)+wrapped(trigger)+'<h1>Inicio</h1><div style="height:2800px" id="recorrido"></div>'+
   script('gsap.from("h1",{y:18,duration:.6});gsap.to("#recorrido",{x:20,scrollTrigger:{scrub:true,start:0,end:700}})'))
 const frame={id:'ejemplo',width:1200,height:780,viewport:'desktop',interactive:true,requirements}
 for(const result of [prepare(html,frame.id,requirements),await w.exportDocument(html,frame)]){
   assert.equal(copies(result,gsap),1)
   assert.equal(copies(result,trigger),1)
   const traced=instrument(result,{...requirements,packages:[]})
   assert.ok(traced.indexOf(gsap.trim())<traced.indexOf(trigger.trim()))
   assert.ok(traced.indexOf(trigger.trim())<traced.indexOf('__rqTrace'))
   assert.ok(traced.indexOf('__rqTrace')<traced.indexOf(app))
 }
 const review=await w.inspectDraft(html,frame,{multiDevice:false,automatic:{budget:0,width:720}})
 for(const mode of ['Player','HTML']){
   assert.ok(review.checks.includes(mode+' GSAP'))
   assert.ok(review.checks.includes(mode+' ScrollTrigger'))
 }
 assert.deepEqual(review.findings.filter(f=>f.category==='integration'),[])
})

test('Conserva contenido inerte, comentarios, scripts identificados y variantes que cambian un solo byte',()=>{
 const copy=wrapped(gsap)
 const inert='<!--'+copy+'--><template>'+copy+'</template><textarea>'+copy+'</textarea>'+
   '<script type="application/json">'+gsap+'</script><script type="module">'+gsap+'</script>'+
   '<script id="original">'+gsap+'</script><script nomodule>'+gsap+'</script>'
 const different=wrapped(gsap.replace('GSAP 3.13.0','GSAP 3.13.1'))+wrapped(gsap+'window.propio=true')+
   wrapped(lenis.replace('Math.max','Math.min'))
 const result=prepare(doc(inert+copy+different),'variantes',{libraries:['gsap','lenis']})
 assert.ok(result.includes(inert+different))
})

test('Permite espacios y mapa final en una copia del kit, sin eliminar el código de alrededor',()=>{
 const code=lenis.split('//# sourceMappingURL=')[0].trim()
 const extras=script('const e=42')
 const result=prepare(doc(wrapped(' \n'+code+'\n//# sourceMappingURL=otra.map \n')+script('\n'+code+'\n')+extras),
   'mapa',{libraries:['lenis']})
 assert.equal(copies(result,code),1)
 assert.ok(result.includes(extras))
 assert.ok(!result.includes('otra.map'))
})

test('Distingue un enlace fijado a otra versión de los enlaces inertes y del CDN del kit',()=>{
 const url=version=>'<script src="https://example.invalid/gsap@'+version+'/dist/gsap.min.js"></script>'
 const pinned=url('3.13.0'),other=url('3.12.0')
 const preserved='<template>'+pinned+other+'</template><!--'+other+'-->'
 const requested={libraries:['gsap']}
 const first=prepare(doc(preserved+pinned),'local',requested)
 assert.ok(first.includes(preserved))
 assert.equal(copies(first,gsap),1)
 assert.equal(copies(first,pinned),1)
 const second=prepare(doc(other),'externo',requested)
 assert.ok(second.includes(other))
 assert.equal(copies(second,gsap),0)
})

test('Un enlace sin versión solo reutiliza el kit si coincide la integridad del archivo completo y se verifica su efecto',async()=>{
 const hash=(algo,text)=>algo+'-'+createHash(algo).update(text).digest('base64')
 const link=(path,sri,attr='')=>'<script src="https://example.invalid/'+path+'" integrity="'+sri+'"'+attr+'></script>'
 const requirements={libraries:['gsap'],motionTarget:'h1'}
 const url='dist/gsap.min.js',pin='gsap@3.13.0/'+url
 for(const algo of ['sha256','sha384','sha512']){
   const exact=hash(algo,gsap)
   assert.equal(copies(prepare(doc(link(url,exact)),'local',requirements),gsap),1)
   for(const original of [link(pin,hash(algo,gsap+' ')),link(url,'sha256-invalid'),link('gsap@3.12.0/'+url,exact),
      link(url,exact,' onload="initialize()"'),link(pin,'')]){
     const kept=prepare(doc(original),'externo',requirements)
     assert.ok(kept.includes(original))
     assert.equal(copies(kept,gsap),0)
   }
 }
 const html=doc(link(url,hash('sha384',gsap))+'<h1>Contenido</h1>'+script('gsap.from("h1",{y:12,duration:.4})'))
 const w=await workspace('kit-verified-file')
 const frame={id:'kit-file',width:1200,height:780,viewport:'desktop',interactive:true,requirements}
 const report=await w.inspectDraft(html,frame,{multiDevice:false,automatic:{budget:0,width:720}})
 assert.deepEqual(report.findings,[])
 for(const mode of ['Player','HTML'])assert.ok(report.checks.includes(mode+' GSAP'))
})

test('Se espera la entrada escalonada de los controles y el desplazamiento de Lenis sin atribuirlo al siguiente botón',async()=>{
 const w=await workspace('kit-scroll')
 const requirements={libraries:['gsap','lenis']}
 const html=doc(`<section style="height:100px;overflow:hidden">
   <div class="enter">Portada</div><div class="enter">Saludo</div>
   <div class="enter"><button id="travel">Explorar</button><button id="dead">Sin acción</button></div>
   </section><div style="height:1600px"></div><h2 id="target">Más información</h2>
   <script>
    const scrollPage=rqLenis({lerp:.16})
    travel.onclick=()=>scrollPage.scrollTo('#target')
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      gsap.fromTo('.enter',{y:90},{y:0,duration:.8,stagger:.64})
   </script>`)
 const p={id:'viaje',width:900,height:600,interactive:true,requirements}
 const r=await w.inspectDraft(html,p,{multiDevice:false,automatic:{budget:0,width:720}})
 for(const mode of ['Player','HTML']){
   assert.ok(r.checks.includes(mode+' button #travel'))
   assert.ok(r.checks.includes(mode+' GSAP'),JSON.stringify(r.findings))
   assert.ok(r.checks.includes(mode+' GSAP+Lenis'))
   assert.ok(r.findings.some(f=>f.mode===mode&&f.selector==='#dead'&&f.status==='partial'))
 }
 assert.deepEqual(r.findings.filter(f=>f.selector!=='#dead'),[])
})
