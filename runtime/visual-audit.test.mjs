import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {closeCaptureBrowser,inspectLocalPreview} from '../packages/server/dist/urlExtractor.js'
import {suggestPatch} from './repairs/suggest.mjs'
import {applyChanges} from './review.mjs'

const outDir=await mkdtemp(join(tmpdir(),'riquex-visual-'))
test.after(closeCaptureBrowser)

test('Detecta un número ilegible al recortar la ilustración en móvil y comprueba el nuevo encuadre',async()=>{
 const art='<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="#132132"/><rect width="200" height="65" fill="#fed588"/></svg>'
 const card='<button>'+art+'<span class="index">01</span></button>'
 const css='button{position:relative;width:200px;height:300px;padding:0;border:0;background:white;color:#132132}'+
   'svg{position:absolute;inset:0;width:100%;height:100%}span{position:absolute;top:12px;left:18px;font:bold 16px sans-serif}'+
   '@media(max-width:600px){button{height:150px}}'
 const options={multiDevice:true,automatic:{budget:2,width:1024,compact:true}}
 const first=await inspect('<style>'+css+'</style>'+card,options)
 const issues=first.findings.filter(f=>f.code==='contrast.image')
 assert.equal(issues.length,1)
 assert.equal(issues[0].viewport,'Mobile 390×820')
 assert.match(issues[0].message,/01/)
 assert.equal(issues[0].suggestedColor,undefined)
 assert.equal(first.screenshots.length,2)
 const fixed=await inspect('<style>'+css+'</style>'+card.replace('xMidYMid','xMidYMin'),options)
 assert.deepEqual(fixed.testedViewports,first.testedViewports)
 assert.equal(fixed.findings.some(f=>f.category==='contrast'),false)
})

test('El fondo real de un rótulo puede ser legible aunque el contenedor tenga el mismo color que el texto',async()=>{
 const html='<style>article{position:relative;background:#fff;color:#fff;width:250px;height:150px}'+
   'svg{position:absolute;inset:0}span{position:absolute;left:15px;top:15px}</style>'+
   '<article><svg width="250" height="150"><rect width="250" height="150" fill="#102331"/></svg><span>Costa norte</span></article>'
 const report=await inspect(html)
 assert.equal(report.findings.some(f=>f.category==='contrast'),false)
 assert.equal(report.screenshots.length,0)
})

function inspect(body,options={}){
 const html='<!doctype html><meta charset="utf-8"><style>body{margin:0;color:black;background:white}</style>'+body
 return inspectLocalPreview({outDir,filePrefix:'audit',url:'data:text/html;charset=utf-8,'+encodeURIComponent(html),
   width:1200,height:780,multiDevice:false,automatic:{budget:0,width:720,compact:true},...options})
}

test('Recupera el microdesplazamiento desde el espaciado sin recortar filas ni alterar móvil',async()=>{
 const html='<style>main{display:grid;grid-template-columns:1fr 1fr;padding:46px 0 66px}'+
   '@media(max-width:800px){main{grid-template-columns:1fr;padding:24px 0}}</style>'+
   '<main><div style="height:736px">Fila completa</div><div>Última fila</div></main>'
 const initial=await inspect(html)
 const fix=suggestPatch(html,{},initial.findings)
 assert.deepEqual(fix.targets,['main'])
 const updated=applyChanges(html,fix.patches)
 assert.doesNotMatch(updated,/overflow|display:none|!important/)
 const after=await inspect(updated)
 assert.ok(!after.findings.some(f=>f.category==='overflow'))
 assert.equal(after.scrollHeight,780)
 const mobile={width:390,height:650}
 assert.equal((await inspect(updated,mobile)).scrollHeight,(await inspect(html,mobile)).scrollHeight)
 const short=await inspect(updated,{height:650})
 assert.ok(short.scrollHeight>=736+32)
 const insufficient=html.replace('46px 0 66px','8px 0 8px').replace('736px','812px')
 const report=await inspect(insufficient)
 assert.ok(report.findings.some(f=>f.category==='overflow'))
 assert.equal(suggestPatch(insufficient,{},report.findings),undefined)
})

test('Solo se admite el favorito independiente en la esquina de una foto sin tapar texto',async()=>{
 const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140"><rect width="240" height="140"/></svg>')
 const card=(extra,text='')=>'<article style="position:relative;width:240px"><button style="display:block;border:none;padding:0">'+
   '<img src="'+image+'" style="display:block">Modelo'+text+'</button>'+
   '<button style="position:absolute;right:10px;top:10px;width:36px;height:36px;'+extra+'" aria-label="Favorito" aria-pressed="false"><svg width="12" height="12"></svg></button></article>'
 const result=await inspect(card('')+card('pointer-events:none')+card('','<b style="position:absolute;right:12px;top:15px">IVA</b>'))
 const overlaps=result.findings.filter(f=>f.category==='overlap')
 assert.equal(overlaps.length,2)
 assert.ok(overlaps[0].selector.includes('article:nth-of-type(2)'))
 assert.ok(overlaps[1].selector.includes('article:nth-of-type(3)'))
})

test('La captura se centra en el segundo texto repetido y los solapamientos tienen un ancla CSS',async()=>{
 const html=`<style>button{position:absolute;top:6010px;left:20px}</style>
   <p class="w-[48px]">Texto visible</p>
   <p class="w-[48px]" style="margin-top:6000px;width:48px;white-space:nowrap;overflow:hidden">Texto recortado</p>
   <button id="2:a">Primero</button><button id="b">Segundo</button>`
 const r=await inspect(html,{automatic:{budget:1,width:720}})
 assert.equal(r.incomplete,false)
 assert.ok(r.screenshots[0].yStart>5600)
 const overlap=r.findings.find(f=>f.category==='overlap')
 assert.ok(overlap.message.includes('#b'))
 const crop=await inspect(html,{automatic:{budget:1,width:720,region:overlap.selector}})
 assert.equal(crop.screenshots[0].region,overlap.selector)
 assert.ok(crop.screenshots[0].yStart>5900)
})

test('Contraste OKLCH y umbral AA exacto sin avisos por fondos opacos o translúcidos legibles',async()=>{
 const r=await inspect(`<p id="oklch" style="color:oklch(.6 .1 280);background:oklch(.6 .1 280)">Sin contraste</p>
   <p id="limite" style="color:#7a7a7a">Texto normal</p>
   <p style="color:#7a7a7a;font-size:26px">Texto grande</p>
   <p style="color:white;background:rgba(0,0,0,.8)">Texto sobre negro translúcido</p>
   <p style="color:oklch(0.95 0 0);background:oklch(0.2 0 0)">Texto claro</p>`)
 const low=r.findings.filter(f=>f.category==='contrast')
 assert.deepEqual(low.map(f=>f.selector),['#oklch','#limite'])
 assert.match(low[1].message,/4\.29:1/)
})

test('El contraste se mide sobre cada nodo de texto y propone un color que pasa el umbral',async()=>{
 const r=await inspect(`<p style="color:#eee"><span style="color:black">Texto legible</span></p>
   <p><span id="dato" style="color:#ddd">Cantidad pendiente</span></p>
   <div id="monto" style="color:#333;background:black">Saldo a pagar</div>`)
 const low=r.findings.filter(f=>f.category==='contrast')
 assert.equal(low.length,2)
 assert.equal(low.find(f=>f.selector==='#dato')?.suggestedColor,'#000')
 assert.equal(low.find(f=>f.selector==='#monto')?.suggestedColor,'#fff')
})

test('Distingue tinta translúcida de opacidad de grupo que no se puede corregir solo con color',async()=>{
 const r=await inspect(`<p id="tinta" style="color:rgb(0 0 0 / 10%)">Texto claro</p>
   <div style="opacity:.5"><p id="grupo" style="opacity:.13">Información legal</p></div>`)
 const low=r.findings.filter(f=>f.category==='contrast')
 assert.equal(low.length,2)
 assert.equal(low.find(f=>f.selector==='#tinta')?.suggestedColor,'#000')
 assert.ok(low.some(f=>f.selector==='#grupo'&&!f.suggestedColor&&!f.opacityTarget))
})

test('Solo propone restaurar la opacidad si la tinta original alcanza el contraste necesario',async()=>{
 const r=await inspect(`<p id="legal" style="opacity:.13">Información legal</p>
   <p id="claro" style="opacity:.13;color:#ddd">Información de entrega</p>`)
 const low=r.findings.filter(f=>f.category==='contrast')
 assert.equal(low.length,2)
 assert.equal(low.find(f=>f.selector==='#legal').opacityTarget,'#legal')
 assert.equal(low.find(f=>f.selector==='#claro').opacityTarget,undefined)
 assert.ok(low.every(f=>!f.suggestedColor))
})

test('Omite una sugerencia de opacidad cuando el dueño cambia entre tamaños',async()=>{
 const r=await inspect(`<style>#grupo{opacity:.2}@media(max-width:500px){#grupo{opacity:1}p{opacity:.2}}</style>
   <div id="grupo"><p>Información esencial</p></div>`,{multiDevice:true})
 assert.equal(r.findings.length,1)
 assert.equal(r.findings[0].category,'contrast')
 assert.equal(r.findings[0].opacityTarget,undefined)
})

test('No propone un único color si el fondo cambia de blanco a negro en móvil',async()=>{
 const r=await inspect(`<style>p{color:#eee}@media(max-width:420px){p{color:#111;background:black}}</style>
   <p>Saldo disponible</p>`,{multiDevice:true})
 const low=r.findings.filter(f=>f.category==='contrast')
 assert.equal(low.length,1)
 assert.equal(low[0].suggestedColor,undefined)
 assert.match(low[0].viewport,/Mobile/)
})

test('Localiza el contenedor que recorta el texto de otro elemento en ambos ejes',async()=>{
 const r=await inspect(`<div id="caja" style="width:86px;overflow:hidden">
     <p style="margin:0;white-space:nowrap">Texto de suscripción mensual</p></div>
   <div id="alto" style="height:23px;overflow:clip">
     <div style="width:85px;line-height:20px">Texto distribuido en varias líneas</div></div>`)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['clipping','#caja'],['clipping','#alto']])
 assert.equal(r.findings[0].wrapTarget,'p')
 assert.equal(r.findings[1].wrapTarget,undefined)
})

test('Nunca sugiere partir código ni texto preformateado al recortarlos',async()=>{
 const r=await inspect(`<pre style="width:60px;overflow:hidden">Esta línea conserva el formato.</pre>
   <div style="width:50px;overflow:hidden"><code>ProcesoDeValidación</code></div>`)
 assert.equal(r.findings.length,2)
 assert.ok(r.findings.every(f=>f.category==='clipping'&&!f.wrapTarget))
})

test('Conserva la elipsis, las líneas limitadas y las diapositivas fuera de vista sin alertas',async()=>{
 const r=await inspect(`<p style="width:80px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden">Descripción del producto mensual</p>
   <div style="width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><span>Nombre del proyecto</span></div>
   <div style="display:flex;overflow:hidden;width:100px"><p style="min-width:100px">Inicio</p><p style="min-width:100px">Final</p></div>`)
 assert.deepEqual(r.findings,[])
})

test('Detecta una sección invisible por el padre sin penalizar variantes ocultas ni display contents',async()=>{
 const r=await inspect(`<main style="display:contents"><h1>Sección del catálogo</h1></main>
   <div hidden><img src="data:image/png;base64,AAAA"><section>Sección alternativa oculta</section></div>
   <div aria-hidden="true"><section style="opacity:0">Decoración repetida</section></div>
   <div style="opacity:0"><section id="oferta">Ofertas de temporada</section></div>
   <img id="rota" src="data:image/png;base64,AAAA">`)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['broken-media','#rota'],['hidden-section','#oferta']])
 assert.equal(r.findings[1].opacityTarget,'div:nth-of-type(3)')
})

test('La sección identifica al dueño estático de opacidad sin tocar grupos compartidos',async()=>{
 const r=await inspect(`<section id="aviso" style="opacity:0">Recordatorio de matrícula</section>
   <div style="opacity:0"><section id="sede">Dirección de la sede</section><p>Otro texto</p></div>`)
 assert.deepEqual(r.findings.map(f=>[f.selector,f.opacityTarget]),[['#aviso','#aviso'],['#sede',undefined]])
})

test('Evita revelar paneles controlados y transiciones mediante un parche de opacidad',async()=>{
 const r=await inspect(`<button aria-controls="panel">Mostrar</button>
   <section id="panel" style="opacity:0">Contenido desplegable</section>
   <section id="entrada" style="opacity:0;transition:opacity .2s">Entrada gradual</section>`)
 assert.equal(r.findings.length,2)
 assert.ok(r.findings.every(f=>f.category==='hidden-section'&&!f.opacityTarget))
})

test('Compara contenido entre tamaños y respeta versiones alternativas, plantillas y desplegables',async()=>{
 const r=await inspect(`<style>
    #duplicado,#plantilla{display:none}
    @media(max-width:500px){#mapa,#sede,#panel{display:none}#duplicado{display:block}}
   </style>
   <section id="mapa"><h2>Cómo llegar</h2><p>El autobús para delante de la puerta principal del recinto.</p></section>
   <section id="sede"><h2>Nuestra sede</h2><p>Nos encontrarás muy cerca del puerto, junto a la plaza central.</p></section>
   <p id="duplicado">Nos encontrarás muy cerca del puerto, junto a la plaza central.</p>
   <section id="plantilla"><h2>Artículos recientes</h2><p>Este contenido se utiliza como plantilla para próximas publicaciones.</p></section>
   <button aria-controls="panel">Opciones</button>
   <section id="panel"><h2>Más opciones</h2><p>Estas preferencias se pueden consultar en el menú desplegable.</p></section>`,{multiDevice:true})
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector,f.viewport]),[['hidden-section','#mapa','Mobile 390×820']])
 assert.equal(r.findings[0].revealTarget,'#mapa')
})

test('Un contenedor oculto, una cuadrícula y un diálogo no se fuerzan a display block',async()=>{
 const r=await inspect(`<style>
    #lista{display:grid}
    @media(max-width:500px){#grupo,#lista,#resumen{display:none}}
   </style>
   <div id="grupo"><section id="ubicacion"><h2>Nuestra tienda</h2><p>La tienda está situada en la avenida principal de la ciudad.</p></section></div>
   <section id="lista"><h2>Categorías principales</h2><p>Consulte los detalles de cada servicio en el apartado de la derecha.</p></section>
   <dialog open><section id="resumen"><h2>Opciones de reserva</h2><p>Seleccione una fecha para confirmar la disponibilidad de los alojamientos.</p></section></dialog>`,{multiDevice:true})
 const hidden=r.findings.filter(f=>f.category==='hidden-section')
 assert.deepEqual(hidden.map(f=>f.selector),['#ubicacion','#lista'])
 assert.ok(hidden.every(f=>!f.revealTarget))
})

test('Solo sugiere crecer al texto ordinario y ajustar una cuadrícula que tiene un mínimo excesivo',async()=>{
 const r=await inspect(`<style>
   p,pre{height:36px;overflow:hidden;line-height:22px}#grid{display:grid;min-width:1600px}
   </style>
   <p class="notas">Primer paso<br>Segundo paso<br>Tercer paso</p>
   <pre>Alfa<br>Beta<br>Gamma</pre>
   <div id="grid">Lista de eventos</div>`)
 assert.equal(r.findings.find(f=>f.category==='overflow').fitTarget,'#grid')
 assert.deepEqual(r.findings.filter(f=>f.category==='clipping').map(f=>f.growTarget),['p.notas',undefined])
})

test('Evalúa el contraste al final de entradas CSS y distingue una entrada pausada',async()=>{
 const r=await inspect(`<style>@keyframes aparecer{from{opacity:0}to{opacity:1}}
   section{animation:aparecer 1s 5s both}p{animation:aparecer 20s linear both}</style>
   <section>Entrada con retardo</section>
   <section id="pausa" style="animation-play-state:paused">Entrada que no avanza</section>
   <p>Texto en transición</p>
   <p id="ilegible" style="color:#ddd">Color incorrecto al finalizar la transición</p>`)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['hidden-section','#pausa'],['contrast','#ilegible']])
 assert.equal(r.findings[0].opacityTarget,undefined)
 assert.equal(r.findings[1].suggestedColor,'#000')
})

test('Un titular transparente se detecta sin duplicar avisos del padre ni marcar diapositivas',async()=>{
 const r=await inspect(`<div aria-roledescription="carousel"><h1 style="opacity:0">Siguiente</h1></div>
   <section style="opacity:0"><h1>Contenedor oculto</h1></section>
   <h1 id="titulo" style="opacity:0">Novedades</h1>`)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['hidden-section','section'],['hidden-section','#titulo']])
})

test('Respeta el relleno real del texto al decidir si basta cambiar color',async()=>{
 const r=await inspect(`<p style="color:white;-webkit-text-fill-color:black">Texto oscuro</p>
   <p id="tinta" style="-webkit-text-fill-color:#ddd">Texto casi blanco</p>`)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['contrast','#tinta']])
 assert.equal(r.findings[0].suggestedColor,undefined)
})

test('Las imágenes lazy autocontenidas se validan aunque estén fuera del área visible',async()=>{
 const r=await inspect(`<div style="margin-top:8000px">
   <img loading="lazy" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22/%3E">
   <img loading="lazy" id="rota" src="data:image/png;base64,AAAA"></div>`)
 assert.equal(r.incomplete,false)
 assert.deepEqual(r.findings.map(f=>[f.category,f.selector]),[['broken-media','#rota']])
})

test('Un cambio de tamaño con el render bloqueado deja pendiente sólo la vista afectada',{timeout:12000},async()=>{
 const r=await inspect(`<p>Contenido</p><script>
   const render=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=callback=>innerWidth===390 ? 0 : render(callback)
 </script>`,{multiDevice:true})
 assert.equal(r.incomplete,true)
 assert.deepEqual(r.testedViewports,['1200×780','Tablet 768×900'])
 assert.ok(r.findings.some(f=>f.viewport==='Mobile 390×820'&&f.status==='unverified'))
})

test('Una fuente WOFF2 ilegible no se acredita como revisión visual completa',async()=>{
 const r=await inspect(`<style>@font-face{font-family:Fallida;src:url(data:font/woff2;base64,AAAA)}
   p{font-family:Fallida,sans-serif}</style><p>Fuente fallida</p>`)
 assert.equal(r.incomplete,true)
 assert.ok(r.findings.some(f=>f.status==='unverified'&&f.message.includes('Fallida')))
})

test('Cancelar antes de medir conserva el tamaño real y no acredita los tamaños planeados',async()=>{
 const r=await inspect('<p>Cancelada</p>',{multiDevice:true,width:844,height:580,isCancelled:()=>true})
 assert.equal(r.viewportWidth,844)
 assert.equal(r.viewportHeight,580)
 assert.deepEqual(r.testedViewports,[])
 assert.equal(r.incomplete,true)
})

test('Dos controles que pisan el mismo título conservan identidades separadas por destino',async()=>{
 const {findings}=await inspect(
   '<style>h1,button{position:absolute;top:32px;margin:0;width:360px;height:56px}'+
   'h1{left:0}button{width:110px;left:20px}#next{left:190px}</style>'+
   '<h1 id="title">Novedades</h1><button id="prev">Anterior</button><button id="next">Siguiente</button>')
 const pairs=findings.filter(f=>f.code==='layout.overlap')
 assert.deepEqual(pairs.map(f=>[f.selector,f.evidence.target]),[['#title','#prev'],['#title','#next']])
})
