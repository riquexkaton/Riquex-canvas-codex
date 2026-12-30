import test from 'node:test'
import assert from 'node:assert/strict'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {dependencies} from './kit.mjs'
import {verifyFrame} from './verify.mjs'

test.after(closeCaptureBrowser)

async function check(body,interactions){
 const html='<!doctype html><html><body>'+body+'</body></html>'
 const p={id:'interaction',width:800,height:600,interactive:true}
 return verifyFrame({preview:html,exported:async()=>html,html,p,req:dependencies(html,{interactions})})
}
const click=(expect,visible=true)=>({selector:'#go',action:'click',expect,visible})

test('Restablecer se prueba tras cambiar un valor y no se acredita por modificar una etiqueta',async()=>{
 const page=action=>'<input id="level" type="range" value="30"><button onclick="'+action+'">Restablecer valores</button>'
 const good=await check(page('level.value=level.defaultValue'))
 assert.equal(good.summary.verified,2,JSON.stringify(good.findings))
 assert.ok(good.passed.every(x=>x.includes('Restablecer')))
 const bad=await check(page("this.textContent='Listo'"))
 assert.equal(bad.summary.partial,2,JSON.stringify(bad.findings))
})

test('Restablecer admite cambios pendientes y una devolución diferida al valor nativo',async()=>{
 const page=action=>'<input id="level" type="range" min="2" max="10"><script>level.value=8</script>'+
   '<button onclick="'+action+'">Restablecer valores</button>'
 const good=await check(page('setTimeout(()=>level.value=6,80)'))
 assert.equal(good.summary.verified,2,JSON.stringify(good.findings))
 const fake=await check(page("this.textContent='Listo'"))
 assert.equal(fake.summary.partial,2)
 assert.equal(fake.summary.verified,0)
})

test('Un control ausente, deshabilitado o reemplazado por otro no acredita el restablecimiento',async()=>{
 const fields=['','<input type=range value=30 disabled>','<input type=range value=30 id=level>']
 for(const input of fields){
   const handler=input.includes('id=level')?'level.outerHTML=level.outerHTML':"this.textContent='Listo'"
   const r=await check(input+'<button onclick="'+handler+'">Restablecer ajustes</button>')
   assert.equal(r.summary.partial,2)
   assert.equal(r.summary.verified,0)
 }
})

test('Un resultado ya visible no acredita un clic por mero foco o cambios ajenos',async()=>{
 const r=await check('<button id="go" onclick="document.querySelector(\'p\').textContent+=1">Ver</button><aside>Panel</aside><p>0</p>',
   [click('#go'),click('aside')])
 assert.equal(r.summary.partial,4)
 assert.equal(r.incomplete,true)
 assert.equal(r.passed.length,0)
 assert.ok(r.findings.every(f=>f.status==='partial'&&f.selector==='#go'))
})

test('Ocultar un elemento ya oculto o inexistente queda sin confirmar',async()=>{
 const r=await check('<button id="go">Cerrar</button><aside hidden>Panel</aside>',
   [click('aside',false),click('#absent',false)])
 assert.equal(r.summary.partial,4)
 assert.equal(r.summary.verified,0)
 assert.equal(r.incomplete,true)
})

test('Se reconoce el cambio de texto diferido y de estado del resultado visible',async()=>{
 const r=await check(`<button id="go" aria-pressed="false" onclick="this.ariaPressed=String(this.ariaPressed!=='true');setTimeout(()=>document.querySelector('output').textContent='Listo',120)">Ver</button><output>Inicio</output>`,
   [click('output'),click('#go')])
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
})

test('Cada acción de apertura y cierre se compara con el estado anterior',async()=>{
 const r=await check(`<button id="go" onclick="document.querySelector('aside').toggleAttribute('hidden')">Alternar</button><aside hidden>Panel</aside>`,
   [click('aside'),click('aside',false)])
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
})

test('Un cambio en el control no acredita el resultado solicitado si sigue oculto',async()=>{
 const r=await check(`<button id="go" onclick="this.textContent='Abierto'">Abrir</button><aside hidden>Panel</aside>`,[click('aside')])
 assert.equal(r.summary.failed,2)
 assert.equal(r.summary.verified,0)
})

test('Un cambio de opacidad puede mostrar u ocultar el objetivo sin perder su caja CSS',async()=>{
 const r=await check(`<button id="go" onclick="tray.style.opacity=1-tray.style.opacity">Alternar</button>
   <div id="tray" style="opacity:0"><aside>Panel</aside></div>`,[click('aside'),click('aside',false)])
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
})

test('Retirar hidden sin pintar el destino no acredita una apertura',async()=>{
 const r=await check(`<button id="go" onclick="tray.hidden=false">Abrir</button>
   <aside hidden id="tray" style="opacity:0">Panel</aside>`,[click('#tray')])
 assert.equal(r.summary.failed,2)
})

test('El hover previo al clic no acredita la apertura mediante clic',async()=>{
 const r=await check(`<style>#go:hover+#tray{display:block}</style>
   <button id="go">Ver</button><aside id="tray" hidden>Panel</aside>`,[click('#tray')])
 assert.equal(r.summary.partial,2)
})

test('El desplazamiento hasta el elemento solicitado sí es una respuesta al clic',async()=>{
 const r=await check(`<button id="go" onclick="tray.scrollIntoView()">Ir al pie</button>
   <div style="height:1100px"></div><footer id="tray">Pie</footer>`,[click('#tray')])
 assert.equal(r.summary.verified,2)
})

test('Un temporizador, una clase sin efecto y el hover no acreditan un botón automático',async()=>{
 const r=await check(`<button>Comprar</button><button onclick="this.className='active'">Más</button>
   <button onmouseover="this.textContent='Pulsa aquí'">Leer</button>
   <p id="tick">0</p><script>setInterval(()=>tick.textContent++,20)</script>`)
 assert.equal(r.summary.verified,0)
 assert.equal(r.summary.partial,6)
})

test('El detector automático exige contenido visible, también en diálogos abiertos',async()=>{
 const r=await check(`<button aria-controls="tray" aria-expanded="false"
    onclick="tray.open=!tray.open;this.ariaExpanded=String(tray.open)">Abrir</button>
   <dialog id="tray" style="opacity:0">Panel</dialog>
   <button onclick="card.hidden=false">Ver</button><aside id="card" style="opacity:0" hidden>Tarjeta</aside>`)
 assert.equal(r.summary.failed,2)
 assert.equal(r.summary.partial,2)
})

test('Se reconoce una respuesta directa y un menú que monta y desmonta el panel',async()=>{
 const r=await check(`<button id="go" aria-controls="nav" aria-expanded="false">Menú</button>
   <button onclick="result.textContent='Listo'">Activar</button><output id="result">Inicio</output>
   <script>go.onclick=()=>{
     const panel=document.getElementById("nav")
     if(panel)panel.remove()
     else document.body.insertAdjacentHTML("beforeend","<nav id='nav'>Contenido</nav>")
     go.ariaExpanded=String(!panel)
   }</script>`)
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
})

test('Un clic en un botón transparente no acredita la interacción pedida',async()=>{
 const r=await check(`<button id="go" style="opacity:0" onclick="tray.hidden=false">Abrir</button>
   <aside id="tray" hidden>Panel</aside>`,[click('#tray')])
 assert.equal(r.summary.failed,2)
})

test('Se rechazan los paneles sin área y los botones reemplazados sin efecto visible',async()=>{
 const r=await check(`<button aria-controls="tray" aria-expanded="false"
   onclick="tray.hidden=!tray.hidden;this.ariaExpanded=String(!tray.hidden)">Abrir</button>
   <aside id="tray" hidden style="width:0;height:0;overflow:hidden">Panel</aside>
   <button onclick="this.outerHTML='<button>Guardar</button>'">Guardar</button>`)
 assert.equal(r.summary.failed,2)
 assert.equal(r.summary.partial,2)
})

test('Dos desplegables superpuestos se comprueban sin forzar clics en el destino cubierto',async()=>{
 const r=await check(`<style>button{display:block;height:32px}.options{position:absolute;z-index:2;width:220px;height:90px;background:white}</style>
   <button id="family" aria-expanded="false">Familia</button><div class="options" hidden><button>Nombre</button></div>
   <button id="weight" aria-expanded="false">Peso</button><div class="options" hidden><button>Regular</button></div>
   <script>for(const b of document.querySelectorAll('[aria-expanded]'))b.onclick=()=>{
     const panel=b.nextElementSibling
     panel.hidden=!panel.hidden;b.ariaExpanded=String(!panel.hidden)
   }</script>`,[
    {selector:'#family',expect:'#family + .options',action:'click'},
    {selector:'#weight',expect:'#weight + .options',action:'click'}
   ])
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
})

test('Una secuencia que selecciona una opción conserva abierto el menú hasta ese paso',async()=>{
 const r=await check(`<button id="go" aria-expanded="false" onclick="panel.hidden=!panel.hidden;this.ariaExpanded=String(!panel.hidden)">Abrir</button>
   <div id="panel" style="position:absolute" hidden>
    <button id="choose" onclick="feedback.hidden=false;panel.hidden=true;go.ariaExpanded='false'">Elegir</button>
   </div><p id="feedback" hidden>Opción elegida</p>`,[click('#panel'),{action:'click',selector:'#choose',expect:'#feedback'}])
 assert.equal(r.summary.verified,4)
 assert.deepEqual(r.findings,[])
})

test('Solo se acredita una paleta sin texto cuando las opciones se pintan y se vuelven a ocultar',async()=>{
 const palette=(id,style='')=>`<div><button id="${id}" aria-expanded="false" onclick="const p=this.parentElement.lastElementChild;p.hidden=!p.hidden;this.ariaExpanded=String(!p.hidden)">Colores</button>
   <input><div hidden><button aria-label="Azul" style="width:25px;height:25px;background:blue;${style}"></button></div></div>`
 const r=await check(palette('bg')+palette('fg')+palette('broken','opacity:0'))
 assert.equal(r.summary.verified,4)
 assert.equal(r.summary.failed,2)
 assert.ok(r.findings.every(f=>f.selector==='#broken'))
})

test('Un diálogo automático se cierra antes de medir el siguiente control y se mantiene la alerta del botón sin efecto',async()=>{
 const r=await check(`<button id="open" onclick="panel.showModal()">Abrir</button><dialog id="panel">Opciones</dialog>
   <button id="next" onclick="this.textContent='Hecho'">Continuar</button>
   <button id="dead">Sin respuesta</button>`)
 assert.ok(r.passed.includes('Player button #next'))
 assert.equal(r.summary.verified,4)
 assert.equal(r.summary.partial,2)
 assert.ok(r.findings.every(f=>f.selector==='#dead'))
 assert.ok(r.findings.every(f=>f.noClickEffect))
})

const gallery=(prev,close='viewer.close()')=>
  `<button id="go" onclick="viewer.showModal()">Galería</button>
   <button id="again" onclick="viewer.showModal()">Fotos</button>
   <button id="outside" onclick="this.ariaPressed='true'">Guardar</button>
   ${'<p>Una foto del archivo</p>'.repeat(144)}
   <dialog id="viewer">
     <button id="close" aria-label="Cerrar galería" onclick="${close}">×</button>
     <button id="prev" onclick="${prev}">Anterior</button>
     <button id="next" onclick="photo.textContent='Dos'">Siguiente</button>
     <output id="photo">Uno</output>
   </dialog>`
const sequence=[click('#viewer'),{selector:'#next',action:'Enter',expect:'#photo'}]

test('Galería abierta desde el teclado se comprueba antes de cerrar y volver a la página larga',async()=>{
 const r=await check(gallery("photo.textContent='Uno'"),sequence)
 assert.deepEqual(r.findings,[])
 for(const view of ['Player','HTML']){
   assert.ok(r.passed.includes(view+' button #prev'))
   assert.ok(r.passed.includes(view+' button #close'))
   assert.ok(r.passed.includes(view+' button #again'))
   assert.ok(r.passed.includes(view+' button #outside'))
 }
})

test('Un cierre falso y un botón anterior inerte quedan pendientes aunque Escape permita continuar',async()=>{
 const r=await check(gallery('',"this.textContent='Cerrado'"),sequence)
 assert.equal(r.summary.partial,4)
 assert.deepEqual(r.findings.map(f=>f.selector).sort(),['#close','#close','#prev','#prev'])
 assert.ok(r.passed.includes('Player button #outside'))
 assert.ok(r.passed.includes('HTML button #outside'))
})

test('Cambiar el nombre o el índice sin cambiar el paisaje no acredita la navegación de la galería',async()=>{
 const art='<svg width="70" height="40"><rect id="land" fill="red" width="60" height="30"/></svg>'
 const fixture=gallery("photo.textContent='Uno';viewer.dataset.index=0")
   .replace('<output',art+'<output').replace("photo.textContent='Dos'","photo.textContent='Dos';viewer.dataset.index=1")
 const broken=await check(fixture,sequence)
 assert.equal(broken.summary.partial,4,JSON.stringify(broken.findings))
 assert.deepEqual(broken.findings.map(f=>f.selector).sort(),['#next','#next','#prev','#prev'])
 const good=await check(fixture.replace('index=1',"index=1;land.setAttribute('fill','blue')")
   .replace('index=0',"index=0;land.setAttribute('fill','red')"),sequence)
 assert.deepEqual(good.findings,[])
})

test('Sustituir la galería por otra ventana no acredita el botón de cierre',async()=>{
 const fixture=gallery("photo.textContent='Uno'","viewer.close();other.showModal()")+'<dialog id="other">Sigue abierto</dialog>'
 const bad=await check(fixture,sequence)
 assert.equal(bad.findings.filter(f=>f.selector==='#close').length,2)
 assert.ok(!bad.passed.some(label=>label.includes('button #close')))
})

test('Escape con selector de diálogo cerrado requiere que el mismo diálogo visible cambie de estado',async()=>{
 const actions=[click('#viewer'),{selector:'#next',action:'Escape',expect:'dialog:not([open])',visible:false}]
 const fixture=gallery("photo.textContent='Uno'")
 const good=await check(fixture,actions)
 assert.deepEqual(good.findings,[])
 for(const script of ['event.preventDefault()', "event.preventDefault();viewer.outerHTML='<dialog></dialog>'"]){
   const bad=await check(fixture+'<script>viewer.oncancel=event=>{'+script+'}</script>',actions)
   assert.ok(bad.findings.some(f=>f.check==='Escape #next'&&f.status==='failed'))
   assert.ok(!bad.passed.some(label=>label.includes('Escape #next')))
 }
})

test('Un control bajo otra capa no genera evidencia de un clic sin efecto',async()=>{
 const r=await check('<button id="inaccesible">Abrir</button><div style="position:fixed;inset:0;background:white"></div>')
 assert.equal(r.summary.verified,0)
 assert.equal(r.summary.partial,2)
 assert.ok(r.findings.every(f=>!f.noClickEffect&&f.message.includes('completar el clic')))
})

test('Se prueba el séptimo botón y se avisa si queda alguno fuera del presupuesto',async()=>{
 const button='<button onclick="this.textContent+=1">Incremento</button>'
 const seven=await check(button.repeat(6)+'<button id="dead">Sin acción</button>')
 assert.equal(seven.summary.verified,12)
 assert.equal(seven.summary.partial,2)
 assert.equal(seven.summary.unverified,0)
 assert.ok(seven.findings.every(f=>f.selector==='#dead'))
 const larger=await check(button.repeat(17))
 assert.equal(larger.summary.verified,34)
 assert.equal(larger.summary.unverified,0)
 const r=await check(button.repeat(33))
 assert.equal(r.summary.verified,64)
 assert.equal(r.summary.unverified,2)
 assert.ok(r.findings.every(f=>f.message.includes('32 controles')))
})

test('Se prueba la pestaña activa desde otra vista y cada acción tras reconstruir la lista',async()=>{
 const r=await check('<nav><button class="active" onclick="show(true)">Todos</button><button onclick="show(false)">Otros</button></nav>'+
   '<section id="list"></section><script>const listNode=document.querySelector("#list"),saved=new Set();'+
   'function show(open){listNode.innerHTML=open?[1,2,3].map(n=>"<article><button data-fav="+n+" aria-pressed="+saved.has(n)+" onclick=save("+n+")>Favorito</button></article>").join(""):"Vacío"}'+
   'function save(n){saved.add(n);show(true)}show(true)</script>')
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,10)
})

test('No se da por probada una fila distinta, ambigua ni un redibujado sin efecto',async()=>{
 for(const key of ['data-row="b"','data-row="a"']){
   const item='<button '+key+' onclick="this.textContent+=1">Guardar</button>'
   const r=await check('<section><button onclick="this.parentNode.innerHTML=next">Abrir</button>'+
     '<button data-row="a">Guardar</button></section><script>const next='+JSON.stringify(item+(key.includes('"a"')?item:''))+'</script>')
   assert.equal(r.summary.unverified,2)
 }
 const same=await check('<button data-key="2" onclick="this.outerHTML=this.outerHTML">Inerte</button>')
 assert.equal(same.summary.partial,2)
 assert.equal(same.summary.verified,0)
})

test('Limpiar filtros debe devolver al estado inicial el filtro alterado con el teclado',async()=>{
 const page=js=>'<div><select><option value="">Todos</option><option>Rojo</option></select>'+
   '<button onclick="'+js+'">Limpiar filtros</button></div>'
 const ok=await check(page('this.previousElementSibling.selectedIndex=0'))
 assert.equal(ok.summary.verified,2)
 const fake=await check(page("this.innerText='Listo'"))
 assert.equal(fake.summary.partial,2)
})

test('Limpiar filtros debe vaciar también las selecciones previas del mismo grupo',async()=>{
 const page=action=>'<div><select id="colour"><option value="all">Todos</option><option selected>Rojo</option></select>'+
   '<select id="size"><option value="">Talla</option><option selected>L</option></select>'+
   '<button onclick="'+action+'">Limpiar filtros</button></div>'
 const good=await check(page("for(const s of document.querySelectorAll('select'))s.selectedIndex=0"))
 assert.equal(good.summary.verified,2,JSON.stringify(good.findings))
 for(const action of ["this.textContent='Listo'","document.querySelector('select').selectedIndex=0"]){
   const fake=await check(page(action))
   assert.equal(fake.summary.verified,0)
   assert.equal(fake.summary.partial,2)
 }
})

const editor=`<main>
 <label>Texto del botón<input type="text" id="caption" value="Abrir"></label>
 <label>Radio<input type="range" id="radius" value="8"></label>
 <section><h2>Vista previa</h2><div class="preview"><button id="go">Abrir</button></div></section>
 <output id="result">Cerrado</output>
 <script>
 const update=()=>{go.textContent=caption.value;go.style.borderRadius=radius.value+'px'}
 caption.oninput=radius.oninput=update;update()
 </script></main>`

test('Una vista previa demuestra cambios reversibles de texto y de estilo sin alterar los valores de la prueba siguiente',async()=>{
 const r=await check(editor+`<button id="later"
   onclick="if(caption.value==='Abrir'&&radius.value==='8'&&go.textContent==='Abrir'&&go.style.borderRadius==='8px')this.textContent='Confirmado'">Comprobar</button>`)
 assert.deepEqual(r.findings,[])
 assert.equal(r.summary.verified,4)
 assert.ok(r.passed.includes('HTML Vista previa editable #go'))
 assert.ok(r.passed.includes('Player Vista previa editable #go'))
})

test('La etiqueta de vista previa y un enlace parcial de valores no acreditan una muestra inerte',async()=>{
 for(const page of [editor.replace('go.textContent=caption.value;',''),editor.replace("radius.value+'px'","'8px'"),
   editor.replace('Vista previa','Comprar'),editor.replace('id="go"','id="go" onclick="void 0"')]){
   const r=await check(page)
   assert.equal(r.summary.verified,0)
   assert.equal(r.summary.partial,2)
   assert.ok(r.findings.every(f=>f.selector==='#go'))
 }
 const explicit=await check(editor,[click('#result')])
 assert.equal(explicit.summary.partial,2)
 assert.equal(explicit.summary.verified,0)
})

test('Una opción inicialmente activa se verifica después de cambiar de opción y se detecta si no permite volver',async()=>{
 const group=`<div><button id="one" aria-pressed="true">ES</button><button id="two">EN</button></div>
   <script>for(const el of [one,two])el.onclick=()=>{one.ariaPressed=String(el===one);two.ariaPressed=String(el===two)}</script>`
 const good=await check(group)
 assert.deepEqual(good.findings,[])
 assert.equal(good.summary.verified,4)
 const broken=await check(group.replace('[one,two]','[two]'))
 assert.equal(broken.summary.partial,2)
 assert.ok(broken.findings.every(f=>f.selector==='#one'))
})

test('Se observa una respuesta local al final de una página larga sin acreditar un botón vecino inerte',async()=>{
 const r=await check('<p>Fila</p>'.repeat(150)+`<section><output id="chapter">Uno</output>
   <button onclick="chapter.textContent='Dos'">Siguiente</button><button id="prev">Anterior</button></section>`)
 assert.equal(r.summary.verified,2)
 assert.equal(r.summary.partial,2)
 assert.ok(r.findings.every(f=>f.selector==='#prev'))
})

test('Un carrusel de imágenes requiere una foto válida, aunque también cambie su contador',async()=>{
 const picture=color=>'data:image/svg+xml;base64,'+Buffer.from(
   '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="'+color+'"/></svg>'
 ).toString('base64')
 const r=await check(`<section>
   <img id="photo" width="50" height="50" src="${picture('red')}">
   <output id="number">1</output>
   <button id="next" onclick="photo.src='${picture('blue')}'">Siguiente</button>
   <button id="clone" onclick="photo.outerHTML=photo.outerHTML">Duplicar</button>
   <button id="last" onclick="photo.src='data:image/png;base64,broken';number.textContent='3'">Última</button>
 </section>`)
 assert.equal(r.summary.verified,2)
 assert.equal(r.summary.failed,2)
 assert.ok(r.passed.every(c=>c.endsWith('#next')))
 assert.equal(r.summary.partial,2)
 assert.ok(r.findings.every(f=>f.status==='partial'?f.selector==='#clone':f.selector==='#last'&&f.message.includes('imagen')))
})
