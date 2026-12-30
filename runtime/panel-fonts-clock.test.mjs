import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {recovery} from './recovery.mjs'
import {closeCaptureBrowser,detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'

const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-appearance-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
async function panel(t,html){
 const w=await workspace(t.name)
 const {id}=await w.save({title:'Tipografía',html})
 await w.s.updatePrototype(id,{x:0,y:0,width:800,height:600,viewport:'custom'})
 w.focus=null
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
 page.setDefaultTimeout(6000)
 await page.addInitScript(()=>{window.rqView={x:180,y:118,zoom:.85}})
 await page.goto(url)
 await page.locator('.react-flow__node[data-rq-in-view]').waitFor()
 const shot=async name=>{
   if(process.env.RQ_PERF_SHOT)await page.screenshot({path:process.env.RQ_PERF_SHOT+'-'+name+'.png'})
 }
 return {w,page,id,shot}
}

test('El reloj sigue compacto al alejar el lienzo y perder de vista el último frame',async t=>{
 const {w,page,id,shot}=await panel(t,'<h1>Proyecto</h1>')
 const clock=page.locator('.rq-clock')
 assert.equal(await clock.getAttribute('data-compact'),'true')
 await page.mouse.move(1080,400)
 await page.keyboard.down('Control')
 for(let i=0;i<14;i++)await page.mouse.wheel(0,100)
 await page.keyboard.up('Control')
 await page.waitForFunction(()=>window.rqView.zoom<=.151)
 await page.mouse.wheel(4000,0)
 await page.waitForFunction(()=>document.querySelector('.react-flow__node').getBoundingClientRect().right<0)
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 await shot('fuera')
 assert.equal(await clock.getAttribute('data-compact'),'true')
 assert.ok((await clock.locator('b').boundingBox()).y<50)
 await page.setViewportSize({width:320,height:720})
 await clock.waitFor({state:'hidden'})
 assert.equal(await clock.getAttribute('data-compact'),'true')
 await shot('estrecho')
 await w.s.deletePrototype(id)
 await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
 await page.locator('.rq-clock[data-compact=false]').waitFor()
 assert.equal(await page.locator('.react-flow__node').count(),0)
 await shot('vacio')
})

test('El inspector distingue la fuente pedida de la de reserva sin cambiar el HTML',async t=>{
 const html='<style>body{margin:0}p{margin:0;padding:64px;font:36px "Ficticia817",serif}small{font-family:Manrope}</style><p>Ñandú 42</p><small>Texto</small>'
 const {w,page,id,shot}=await panel(t,html)
 const iframe=page.locator('iframe[data-prototype-id]')
 await iframe.contentFrame().getByText('Ñandú 42').waitFor()
 await page.getByRole('button',{name:'Editar formato'}).click()
 await page.locator('.rq-board .cursor-crosshair.nopan').click({position:{x:96,y:84}})
 const editor=page.locator('[data-format-selection]')
 await editor.getByRole('button',{name:'Texto',exact:true}).click()
 const family=editor.locator('#family > button')
 const warning=editor.locator('#font-warning')
 assert.equal(await family.textContent(),'Ficticia817')
 await warning.waitFor()
 assert.match(await warning.textContent(),/Ficticia817.*serif/)
 const contrast=await warning.evaluate(el=>{
   const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
   const light=color=>{
     ctx.fillStyle=color
     ctx.fillRect(0,0,1,1)
     const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
     return .2126*r+.7152*g+.0722*b
   }
   return (light(getComputedStyle(el).color)+.05)/(light(getComputedStyle(el.getRootNode().getElementById('material')).backgroundColor)+.05)
 })
 assert.ok(contrast>=4.5,String(contrast))
 await family.hover()
 await page.keyboard.press('Tab')
 await family.focus()
 assert.equal(await family.evaluate(el=>el.matches(':focus-visible')),true)
 assert.notEqual(await family.evaluate(el=>getComputedStyle(el).outlineStyle),'none')
 await shot('aviso')
 await family.press('Enter')
 await editor.getByRole('button',{name:'Manrope',exact:true}).click()
 await warning.waitFor({state:'hidden'})
 await editor.getByRole('button',{name:'Cursiva',exact:true}).click()
 await warning.waitFor()
 assert.match(await warning.textContent(),/400 cursiva/)
 await page.setViewportSize({width:380,height:720})
 await page.waitForFunction(()=>document.querySelector('[data-format-selection]').getBoundingClientRect().right<=innerWidth)
 await shot('variante')
 assert.equal(await w.html(id),html)
})

test('El formato valida tamaño, color y borde antes de guardar una sola edición por teclado',async t=>{
 const html='<style>p{font-size:24px;padding:40px}</style><p>Mi título</p><!-- intacto -->'
 const {w,page,id,shot}=await panel(t,html)
 const writes=[]
 page.on('request',request=>{
   if(!request.url().endsWith('/rpc'))return
   const {method,path,body}=request.postDataJSON()
   if(method==='POST'&&path==='api/prototypes/'+id+'/html')writes.push(body)
 })
 const frame=page.locator('iframe[data-prototype-id]').contentFrame()
 await frame.getByText('Mi título').waitFor()
 await page.getByRole('button',{name:'Editar formato'}).click()
 await page.locator('.rq-board .cursor-crosshair.nopan').click({position:{x:82,y:70}})
 const editor=page.locator('[data-format-selection]')
 const button=name=>editor.getByRole('button',{name,exact:true})
 const field=name=>editor.getByRole('textbox',{name,exact:true})
 await button('Texto').click()
 await field('Contenido').fill('Mañana & café')
 for(const [part,name,bad,good] of [
   ['Texto','Tamaño','0','36,5'],
   ['Bordes','Grosor en píxeles','12%','2'],
   ['Bordes','Valor del radio','-1','10%'],
   ['Color','HEX','ggg','083D51']
 ]){
   if(await button(part).getAttribute('aria-expanded')!=='true')await button(part).click()
   const input=field(name)
   await input.fill(bad)
   await input.press('Control+Enter')
   assert.equal(await input.getAttribute('aria-invalid'),'true')
   assert.ok(await input.evaluate(el=>el.getRootNode().activeElement===el))
   assert.equal(writes.length,0)
   await input.fill(good)
   await input.press('Tab')
   assert.equal(await input.getAttribute('aria-invalid'),null)
 }
 await shot('formato-color')
 await button('Listo').press('Control+Enter')
 await editor.waitFor({state:'detached'})
 assert.equal(writes.length,1)
 assert.equal(writes[0].originalHtml,html)
 const saved=await w.html(id)
 assert.match(saved,/Mañana &amp; café/)
 assert.match(saved,/36.5px/)
 assert.match(saved,/border[^;]*2px/)
 assert.match(saved,/10%/)
 assert.match(saved,/rgb\(8, 61, 81\)|#083[dD]51/)
 assert.ok(saved.endsWith('<!-- intacto -->'))
})

for(const player of [false,true])test('Un conflicto de formato conserva el borrador y no sobrescribe el frame en '+(player?'Player':'el lienzo'),async t=>{
 const html='<p style="margin:0;padding:64px">Primer texto</p>'
 const {w,page,id,shot}=await panel(t,html)
 const request=w.request.bind(w)
 const newer='<p>Texto editado en otra ventana</p>'
 w.request=async(path,method,body)=>{
   if(method==='POST'&&path==='api/prototypes/'+id+'/html'){
     assert.equal(body.originalHtml,html)
     await w.save({id,html:newer})
   }
   return request(path,method,body)
 }
 const frame=page.locator(player?'iframe[data-player-prototype-id]':'iframe[data-prototype-id]')
 if(player)await page.getByRole('button',{name:'Probar prototipo'}).click()
 await frame.contentFrame().getByText('Primer texto').waitFor()
 await page.getByRole('button',{name:'Editar formato'}).click()
 await page.locator(player?'.rq-device .cursor-crosshair.nopan':'.rq-board .cursor-crosshair.nopan').click({position:{x:82,y:70}})
 const editor=page.locator('[data-format-selection]')
 await editor.getByRole('button',{name:'Texto',exact:true}).click()
 const field=editor.getByRole('textbox',{name:'Contenido'})
 await field.fill('Mi borrador')
 await editor.getByRole('button',{name:'Listo'}).click()
 const conflict=editor.getByRole('alert')
 await conflict.waitFor()
 assert.match(await conflict.textContent(),/El frame cambió/)
 assert.ok(await conflict.evaluate(el=>{
   const rect=el.getBoundingClientRect()
   return rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight&&
     document.elementFromPoint(rect.left+12,rect.top+10)===el.getRootNode().host
 }))
 assert.equal(await editor.locator('#font-warning').isVisible(),false)
 assert.equal(await w.html(id),newer)
 assert.equal(await field.inputValue(),'Mi borrador')
 await shot(player?'formato-player':'formato-conflicto')
 await editor.getByRole('button',{name:'Cancelar'}).click()
 await editor.getByRole('button',{name:'Descartar'}).click()
 await editor.waitFor({state:'detached'})
 await frame.contentFrame().getByText('Texto editado en otra ventana').waitFor()
 assert.equal(await w.html(id),newer)
})

test('Los enlaces de la cabecera navegan dentro del frame y conservan las acciones del prototipo',async t=>{
 const html=`<!doctype html><html lang="es"><head><meta charset="utf-8">
   <style>header{position:sticky;top:0;background:white;display:flex;gap:12px;flex-wrap:wrap}
   section{min-height:120vh;scroll-margin-top:90px}</style></head><body>
   <header>
     <a href="#">Inicio</a><a href="#env%C3%ADos"><span>Envíos</span></a>
     <a href="#ausente">Sin sección</a><a href="#/cuenta">Cuenta</a>
     <a href="#env%C3%ADos" id="menu">Menú</a><button type="button">Cambiar</button>
     <nav><a href="#env%C3%ADos"><span>Ver envío</span></a><a href="#inicio">Cerrar menú</a></nav>
     <a href="otra.html">Otra página</a><a href="https://destino.invalid/">Externo</a>
   </header>
   <section><output>Portada</output></section><section id="envíos" tabindex="-1">Entrega</section>
   <script>
     const statusText=document.querySelector('output')
     addEventListener('hashchange',()=>{if(location.hash==='#/cuenta')statusText.value='Mi cuenta'})
     document.querySelector('nav').addEventListener('click',e=>{
       e.stopPropagation()
       if(e.target.textContent==='Cerrar menú'){e.preventDefault();statusText.value='Menú cerrado'}
     })
     document.addEventListener('click',e=>{
       if(e.target.id==='menu'){e.preventDefault();statusText.value='Menú abierto'}
       if(e.target.tagName==='BUTTON')statusText.value='Cambio aplicado'
     })
   </script></body></html>`
 const {w,page,id}=await panel(t,html)
 const requests=[]
 await page.route('**/*',route=>{
   if(!route.request().isNavigationRequest())return route.continue()
   requests.push(route.request().url())
   return route.fulfill({contentType:'text/html',body:'Otra página'})
 })
 const board=page.frameLocator('iframe[data-prototype-id]')
 await board.getByText('Envíos').evaluate(el=>el.click())
 await board.locator('section:target').waitFor()
 await page.getByRole('button',{name:'Probar prototipo'}).click()
 await page.getByRole('button',{name:'Ocultar barra superior'}).click()
 const player=page.frameLocator('iframe[data-player-prototype-id]')
 const state=()=>player.locator('body').evaluate(()=>[location.hash,scrollY,document.activeElement.id,document.querySelector('output').value])
 await player.getByRole('link',{name:'Envíos'}).press('Enter')
 await player.locator('section:target').waitFor()
 const [hash,y,focus]=await state()
 assert.equal(hash,'#env%C3%ADos')
 assert.equal(focus,'envíos')
 assert.ok(y>0)
 await player.getByText('Inicio').click()
 assert.deepEqual((await state()).slice(0,2),['',0])
 await player.getByText('Sin sección').click()
 assert.equal((await state())[0],'#ausente')
 await player.getByText('Cuenta').click()
 await player.getByText('Mi cuenta').waitFor()
 await player.getByText('Menú',{exact:true}).click()
 assert.deepEqual(await state(),['#/cuenta',0,'menu','Menú abierto'])
 await player.getByText('Ver envío').click()
 await player.locator('section:target').waitFor()
 assert.equal((await state())[2],'envíos')
 await player.getByText('Cerrar menú').click()
 assert.equal((await state())[0],'#env%C3%ADos')
 assert.equal((await state())[3],'Menú cerrado')
 await player.getByText('Cambiar').click()
 for(const label of ['Otra página','Externo'])await player.getByText(label).click()
 assert.deepEqual(requests,[])
 assert.equal((await state())[3],'Cambio aplicado')
 assert.equal(await w.html(id),html)
 const exported=await w.exportDocument(html,{id})
 assert.doesNotMatch(exported,/__RQ_PROTOTYPE_ID__/)
 await page.setContent(exported)
 await page.getByText('Envíos').click()
 assert.equal(new URL(page.url()).hash,'#env%C3%ADos')
 await page.getByText('Externo').click()
 assert.deepEqual(requests,['https://destino.invalid/'])
})

test('La barra del reproductor deja libres los enlaces centrados y todos sus botones caben en el panel',async t=>{
 const {page}=await panel(t,`<style>body{margin:0}header{display:flex;justify-content:center;gap:12px}</style>
   <header><a href="#inicio">Inicio</a><a href="#planes">Planes</a></header>
   <main id="inicio"><section id="planes">Precios</section></main>`)
 const button=name=>page.getByRole('button',{name,exact:true})
 await button('Probar prototipo').click()
 const frame=page.locator('iframe[data-player-prototype-id]')
 const player=page.frameLocator('iframe[data-player-prototype-id]')
 const controls=page.locator('.rq-player-controls')
 await player.getByRole('link',{name:'Planes'}).waitFor()
 for(const width of [1280,390,320]){
   await page.setViewportSize({width,height:680})
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.rq-player-controls').parentElement).opacity==='1')
   assert.ok(await controls.evaluate(el=>{
     const frame=document.querySelector('iframe[data-player-prototype-id]').getBoundingClientRect()
     return el.getBoundingClientRect().bottom<=frame.top+1&&[...el.querySelectorAll('button')].every(b=>{
       const r=b.getBoundingClientRect()
       return r.left>=frame.left&&r.right<=frame.right&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
     })
   }))
   await player.getByRole('link',{name:'Planes'}).click()
   await player.locator('#planes:target').waitFor()
   await button('Ocultar barra superior').click()
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.rq-player-controls').parentElement).opacity==='0')
   await player.getByRole('link',{name:'Inicio'}).click()
   await player.locator('#inicio:target').waitFor()
   const box=await frame.boundingBox()
   await page.mouse.move(box.x+box.width/2,box.y-4)
   await button('Fijar barra superior').click()
   await button('Ocultar barra superior').waitFor()
 }
 await button('Salir').click()
 await frame.waitFor({state:'detached'})
})

test('Player mantiene la vista durante la carga y reinicia una vez aunque el HTML sea idéntico',async t=>{
 const {w,page,id}=await panel(t,'<input aria-label="Buscar" value="Inicio">')
 const frame=page.locator('iframe[data-player-prototype-id]')
 await page.getByRole('button',{name:'Probar prototipo'}).click()
 const field=frame.contentFrame().getByRole('textbox',{name:'Buscar'})
 await field.fill('En uso')
 const original=await frame.elementHandle()
 const gate=Promise.withResolvers()
 const request=w.request.bind(w)
 let loads=0
 w.request=async(path,method,body)=>{
   if(path==='preview/'+id&&!body.freeze){
     loads++
     await gate.promise
   }
   return request(path,method,body)
 }
 try{
   const pending=page.waitForRequest(req=>{
     if(!req.url().endsWith('/rpc')||req.method()!=='POST')return false
     const {path,body}=req.postDataJSON()
     return path==='preview/'+id&&!body.freeze
   })
   await page.getByRole('button',{name:'Reiniciar vista'}).click()
   await pending
   assert.ok(await original.evaluate(el=>el.isConnected))
   assert.equal(await field.inputValue(),'En uso')
 }finally{gate.resolve()}
 await page.waitForFunction(el=>!el.isConnected,original)
 await field.waitFor()
 assert.equal(await field.inputValue(),'Inicio')
 assert.equal(loads,1)
})
