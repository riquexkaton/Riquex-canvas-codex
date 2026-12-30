import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {recovery} from './recovery.mjs'
import {IMPECCABLE_COMMANDS} from './adapters/shared.mjs'
import {acquireSharedBrowser,closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-forms-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)

async function panel(t,w){
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await acquireSharedBrowser()
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
 t.after(()=>page.context().close())
 page.setDefaultTimeout(6500)
 await page.goto(url)
 await page.getByRole('button',{name:'Biblioteca de referencias'}).waitFor()
 return page
}
async function shot(page,name){
 if(!process.env.RQ_PERF_SHOT)return
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role=listbox],dialog[open] > div,.rq-panel,.rq-side-drawer,.rq-dock,form:has(#rq-direct-status)')).every(el=>
   getComputedStyle(el).opacity==='1'&&!el.getAnimations().some(a=>a.playState==='running')))
 await page.screenshot({path:process.env.RQ_PERF_SHOT+'-'+name+'.png'})
}
function contrast(el,foreground='color'){
 const shell=document.querySelector('.rq-shell'),old=shell.dataset.translucent
 const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
 function light(color){
   ctx.fillStyle=color
   ctx.fillRect(0,0,1,1)
   const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
   return .2126*r+.7152*g+.0722*b
 }
 const ratios=['true','false'].map(mode=>{
   shell.dataset.translucent=mode
   light(getComputedStyle(shell).backgroundColor)
   light(getComputedStyle(el.closest('.rq-panel,.rq-floating-menu,.rq-side-drawer,.rq-dock')).backgroundColor)
   const surface=el.closest('.rq-side-drawer')?el.closest('.os-squircle'):el
   const bg=light(getComputedStyle(surface).backgroundColor),fg=light(getComputedStyle(el)[foreground])
   return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)
 })
 shell.dataset.translucent=old
 return Math.min(...ratios)
}

test('Modo directo persiste por chat, se anuncia al escribir y devuelve las preferencias anteriores',async t=>{
 const w=await workspace(t.name)
 await w.request('api/settings','PATCH',{saveTokens:true,reviewMode:'full'})
 const page=await panel(t,w)
 const button=name=>page.getByRole('button',{name,exact:true})
 const directToggle=page.getByRole('switch',{name:'Modo directo'})
 const savings=page.getByRole('switch',{name:'Ahorrar tokens'})
 const open=async()=>{
   await button('Ajustes y color').click()
   await page.getByRole('button',{name:/Automatización/}).click()
   await directToggle.waitFor()
 }
 const persist=enabled=>page.waitForFunction(async value=>(await window.riquex.request('api/settings')).data?.directMode===value,enabled)
 for(const width of [1280,390,320]){
   await page.setViewportSize({width,height:width===1280?800:700})
   await open()
   assert.equal(await directToggle.isChecked(),false)
   assert.equal(await savings.isChecked(),true)
   await directToggle.focus()
   await page.keyboard.press('Space')
   await persist(true)
   assert.equal(await directToggle.isChecked(),true)
   assert.ok(await directToggle.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
   assert.ok(await page.locator('#rq-direct-help').evaluate(contrast)>=4.5)
   assert.equal(await savings.count(),0)
   assert.equal(await page.locator('#rq-saving-tip').count(),0)
   assert.equal(await button('Exhaustiva').count(),0)
   assert.equal(await page.getByRole('switch',{name:'Inyectar referencias automáticamente'}).count(),0)
   assert.ok(await directToggle.evaluate(el=>el.getBoundingClientRect().right<=innerWidth))
   await shot(page,'directo-'+width)
   await page.reload()
   await page.getByRole('button',{name:/Directo · |Abrir chat de Riquex Canvas/}).click()
   await page.getByPlaceholder('¿Qué quieres diseñar?').fill('Haz una portada')
   const status=page.locator('#rq-direct-status')
   await status.waitFor()
   await page.mouse.move(1,1)
   assert.equal(await button('Enviar a Codex').getAttribute('aria-describedby'),'rq-direct-status')
   await page.waitForFunction(()=>{
     const el=document.getElementById('rq-direct-status')
     return el&&getComputedStyle(el.closest('form')).opacity==='1'&&el.getBoundingClientRect().width>0
   })
   assert.ok(await status.evaluate(contrast)>=4.5)
   assert.ok(await status.evaluate(el=>{
     const a=el.getBoundingClientRect()
     return [...el.closest('form').querySelectorAll('button')].every(button=>{
       const b=button.getBoundingClientRect()
       return b.right<=a.left||b.left>=a.right||b.top>=a.bottom||b.bottom<=a.top
     })
   }))
   await shot(page,'redactar-'+width)
   for(const el of [status,button('Enviar a Codex')])assert.ok(await el.evaluate(node=>{
     const r=node.getBoundingClientRect()
     return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
   }))
   await page.keyboard.press('Escape')
   await open()
   assert.ok(await directToggle.isChecked())
   await directToggle.click()
   await persist(false)
   assert.ok(await savings.isChecked())
   assert.equal(await button('Exhaustiva').getAttribute('aria-pressed'),'true')
   assert.equal(await page.locator('#rq-saving-tip span').textContent(),'Sugerencia')
   await button('Cerrar ajustes').click()
   await page.reload()
 }
})

test('El ahorro por conversación conserva la revisión, el foco y el contraste en panel ancho y estrecho',async t=>{
 const w=await workspace(t.name)
 const page=await panel(t,w)
 const toggle=page.getByRole('switch',{name:'Ahorrar tokens'})
 const balanced=page.getByRole('button',{name:'Equilibrada',exact:true})
 const tip=page.locator('#rq-saving-tip')
 for(const width of [1280,390,320]){
   await page.setViewportSize({width,height:width===1280?800:700})
   await page.getByRole('button',{name:'Ajustes y color'}).click()
   await page.getByRole('button',{name:/Automatización/}).click()
   await toggle.waitFor()
   assert.equal(await toggle.isChecked(),width===390)
   assert.match(await toggle.getAttribute('aria-describedby'),/rq-saving-tip/)
   assert.match(await tip.textContent(),/Ahorrar tokens.*Equilibrada/)
   assert.equal(await tip.locator('span').textContent(),width===390?'Sugerencia activa':'Sugerencia')
   await toggle.focus()
   await page.keyboard.press('Space')
   assert.equal(await toggle.isChecked(),width!==390)
   assert.equal(await tip.locator('span').textContent(),width!==390?'Sugerencia activa':'Sugerencia')
   assert.ok(await tip.evaluate(contrast)>=4.5)
   assert.ok(await tip.locator('span').evaluate(contrast)>=4.5)
   assert.ok(await tip.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth))
   assert.equal(await balanced.getAttribute('aria-pressed'),'true')
   await toggle.scrollIntoViewIfNeeded()
   assert.ok(await toggle.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
   const ratio=await page.locator('#rq-save-tokens-help').evaluate(contrast)
   assert.ok(ratio>=4.5,'Contraste '+ratio)
   const box=await toggle.boundingBox()
   assert.ok(box.x>0&&box.x+box.width<=width)
   await shot(page,'ahorro-'+width)
   await page.waitForFunction(async enabled=>(await window.riquex.request('api/settings')).data?.saveTokens===enabled,width!==390)
   assert.equal((await w.s.readSettings()).reviewMode,'balanced')
   await page.reload()
 }
})

test('La ayuda explica el lienzo, permite buscar sin tildes y conserva el foco en paneles estrechos',async t=>{
 const w=await workspace(t.name)
 const page=await panel(t,w)
 const open=page.getByRole('button',{name:'Ayuda de Riquex Canvas'})
 const help=page.locator('#rq-help')
 const search=help.getByRole('textbox',{name:'Buscar en la ayuda'})
 const content=help.getByRole('region',{name:'Contenido de ayuda'})
 const picker=help.getByRole('combobox',{name:'Tema de ayuda'})
 const topicList=page.getByRole('listbox',{name:'Tema de ayuda'})
 const filters=page.getByRole('listbox',{name:'Filtrar comandos'})
 const focused=locator=>locator.evaluate(el=>el===document.activeElement)
 const topics=['Primeros pasos','Editar y probar','Referencias','Comentarios','Revisión y ahorro','Impeccable']
 for(const width of [1280,390,320]){
   await page.setViewportSize({width,height:width===1280?800:700})
   await open.press('Enter')
   await search.waitFor()
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Buscar en la ayuda')
   assert.equal(await help.locator('select').count(),0)
   assert.match(await content.innerText(),/¿Qué aporta Riquex a Codex\?[^]*comparar versiones[^]*«frame»/)
   assert.equal(await content.getByRole('article').count(),0)
   assert.ok(await content.locator('dd').first().evaluate(contrast)>=4.5)
   await shot(page,'guia-'+width)
   for(const title of topics){
     if(width>=768)await help.getByRole('button',{name:new RegExp('^'+title)}).click()
     else{
       await picker.click()
       await topicList.getByRole('option',{name:title,exact:true}).click()
       await topicList.waitFor({state:'hidden'})
       assert.ok(await focused(picker))
     }
     assert.equal(await help.locator('h2').textContent(),title)
     assert.ok(await content.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
     if(title!=='Impeccable'){
       const images=content.getByRole('img')
       assert.ok(await images.count()>0)
       assert.equal(await images.count(),await content.locator('dt').count())
       // Las capturas se cargan al acercarse a la vista, especialmente en el panel estrecho.
       for(const image of await images.all())await image.scrollIntoViewIfNeeded()
       await page.waitForFunction(()=>[...document.querySelectorAll('#rq-help-content img')].every(img=>img.complete))
       assert.ok(await images.evaluateAll(list=>list.every(img=>
         img.alt&&img.src.startsWith('data:image/webp;base64,')&&img.naturalWidth>=960)))
       await content.evaluate(el=>el.scrollTop=0)
     }
     if(title==='Editar y probar'){
       const thumb=help.getByRole('button',{name:/Ampliar imagen de Ajustar/})
       await thumb.press('Enter')
       const dialog=page.getByRole('dialog',{name:'Ajustar un detalle a mano'})
       await dialog.waitFor()
       await shot(page,'ubicacion-'+width)
       const mark=dialog.locator('[data-help-target="style"]')
       const initial=await mark.boundingBox()
       assert.ok(initial.x>=0&&initial.x+initial.width<=width)
       await dialog.getByRole('button',{name:'Ver de cerca'}).click()
       assert.ok((await mark.boundingBox()).width>initial.width)
       await shot(page,'detalle-'+width)
       await dialog.getByRole('button',{name:'Ver ubicación'}).press('Enter')
       await page.keyboard.press('Escape')
       await dialog.waitFor({state:'detached'})
       assert.ok(await focused(thumb))
       assert.ok(await thumb.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'))
     }
     if(title==='Revisión y ahorro'){
       assert.match(await content.innerText(),/Ahorrar tokens.*Equilibrada/)
       await shot(page,'revision-'+width)
     }
   }
   assert.equal(await content.getByRole('article').count(),IMPECCABLE_COMMANDS.length)
   assert.equal(await content.getByRole('button',{name:/Ejecutar/}).count(),0)
   const filter=help.getByRole('combobox',{name:'Filtrar comandos'})
   assert.equal(await help.locator('select').count(),0)
   await page.mouse.move(1,1)
   await filter.press('Enter')
   await filters.waitFor()
   assert.equal(await filters.getByRole('option').count(),6)
   assert.equal(await filters.getByRole('option',{selected:true}).textContent(),'Todos los comandos')
   assert.ok(await filters.getByRole('option',{selected:true}).evaluate(contrast)>=4.5)
   await page.keyboard.press('ArrowDown')
   assert.ok(await filter.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
   await shot(page,'filtro-'+width)
   if(width===320){
     await page.keyboard.press('End')
     await page.setViewportSize({width,height:380})
     await page.waitForFunction(()=>{
       const option=document.getElementById(document.activeElement?.getAttribute('aria-activedescendant'))
       if(!option||option!==option.parentElement.lastElementChild)return false
       const r=option.getBoundingClientRect(),box=option.parentElement.getBoundingClientRect()
       return r.top>=box.top-1&&r.bottom<=box.bottom+1&&box.top>=0&&box.bottom<=innerHeight
     })
     await page.setViewportSize({width,height:700})
   }
   await page.keyboard.press('Escape')
   await filters.waitFor({state:'hidden'})
   assert.ok(await focused(filter))
   assert.equal(await filter.textContent(),'Todos los comandos')
   await filter.press('Space')
   await page.keyboard.press('ArrowDown')
   await page.keyboard.press('Enter')
   await filters.waitFor({state:'hidden'})
   assert.equal(await filter.textContent(),'Revisar sin editar')
   assert.equal(await content.getByRole('article').count(),3)
   await search.fill('  MODO DIRECTO ')
   assert.match(await content.innerText(),/planificación ni revisión automática/)
   await search.fill('revision automatica')
   assert.match(await content.innerText(),/Equilibrada/)
   await search.fill('/polish')
   assert.equal(await content.getByRole('article').count(),1)
   assert.match(await content.innerText(),/Pulir los detalles/)
   await search.fill('inexistente256')
   assert.match(await content.innerText(),/No encontramos ese tema/)
   await help.getByRole('button',{name:'Borrar búsqueda'}).click()
   assert.ok(await focused(search))
   assert.equal(await filter.textContent(),'Revisar sin editar')
   await search.fill('movil')
   assert.match(await content.innerText(),/móvil/)
   await search.press('Escape')
   assert.equal(await search.inputValue(),'')
   await search.press('Escape')
   await help.waitFor({state:'detached'})
   assert.ok(await focused(open))
 }
})

test('Leer la ayuda no envía comandos y el catálogo solo envía el elegido al frame indicado',async t=>{
 const w=await workspace(t.name)
 const {id}=await w.save({title:'Portada del café',html:'<main>Café</main>'})
 const page=await panel(t,w)
 await page.evaluate(()=>{
   window.commands=[]
   window.riquex.send=async message=>{
     window.commands.push(message)
     if(window.commands.length===1)throw Error('Cancelado')
   }
 })
 await page.getByRole('button',{name:'Ayuda de Riquex Canvas'}).click()
 await page.getByRole('textbox',{name:'Buscar en la ayuda'}).fill('/audit')
 const run=page.getByRole('button',{name:/Ejecutar en Portada del café/})
 await run.waitFor()
 assert.deepEqual(await page.evaluate(()=>window.commands),[])
 await run.click()
 const error=page.locator('#rq-help').getByRole('alert')
 await error.waitFor()
 assert.match(await error.innerText(),/Vuelve a intentarlo/)
 assert.ok(await error.evaluate(contrast)>=4.5)
 assert.equal(await page.locator('#rq-help').isVisible(),true)
 await run.click()
 await page.locator('#rq-help').waitFor({state:'detached'})
 const messages=await page.evaluate(()=>window.commands)
 assert.equal(messages.length,2)
 for(const message of messages){
   assert.match(message,/audit/)
   assert.ok(message.includes(id))
 }
})

test('Categoría mantiene la opción activa en pantalla y separa navegación, selección y cancelación',async t=>{
 const w=await workspace(t.name)
 await w.request('api/references/upload','POST',{title:'Lámina',category:'other',
   imageDataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhcAAAAASUVORK5CYII='})
 const page=await panel(t,w)
 const button=name=>page.getByRole('button',{name,exact:true})
 await button('Biblioteca de referencias').click()
 await button('Ver ficha').click()
 await button('Editar').click()
 const category=page.getByRole('combobox',{name:'Categoría'})
 const list=page.getByRole('listbox',{name:'Categoría'})
 const active=async label=>{
   await list.waitFor()
   await page.waitForFunction(label=>{
     const trigger=document.activeElement
     const box=document.getElementById(trigger.getAttribute('aria-controls'))
     const current=document.getElementById(trigger.getAttribute('aria-activedescendant'))
     if(!box||!current||!box.contains(current)||current.textContent!==label)return false
     const r=current.getBoundingClientRect(),b=box.getBoundingClientRect()
     return r.top>=b.top-1&&r.bottom<=b.bottom+1&&b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth
   },label)
 }
 await page.mouse.move(4,4)
 await category.press('Enter')
 await active('Otro')
 assert.equal(await list.getByRole('option').count(),15)
 assert.ok(await list.getByRole('option',{selected:true}).evaluate(contrast)>=4.5)
 await page.keyboard.press('ArrowDown')
 await active('Página completa')
 assert.notEqual(await category.evaluate(el=>getComputedStyle(el).outlineStyle),'none')
 await shot(page,'categoria')
 await page.keyboard.press('Enter')
 await list.waitFor({state:'hidden'})
 assert.equal(await category.textContent(),'Página completa')
 assert.equal(await category.getAttribute('aria-activedescendant'),null)
 await category.press('Space')
 await page.keyboard.press('ArrowUp')
 await active('Otro')
 await page.keyboard.press('Escape')
 await list.waitFor({state:'hidden'})
 assert.equal(await category.textContent(),'Página completa')
 await category.press('ArrowDown')
 await active('Página completa')
 await page.keyboard.press('Tab')
 assert.equal(await page.evaluate(()=>document.activeElement.ariaLabel),'Tono')
 await list.waitFor({state:'hidden'})
 await page.setViewportSize({width:360,height:640})
 await category.scrollIntoViewIfNeeded()
 await category.press('End')
 await active('Otro')
 await shot(page,'categoria-pequena')
 await page.keyboard.press('Home')
 await active('Página completa')
 await list.getByRole('option',{name:'Portada'}).click()
 assert.equal(await category.textContent(),'Portada')
 await button('Guardar cambios').click()
 await button('Editar').waitFor()
 assert.equal((await w.state()).references[0].category,'hero')
})

for(const ai of [false,true])test('Nuevo frame conserva los datos y permite un solo reintento '+(ai?'con IA':'en blanco'),async t=>{
 const w=await workspace(t.name)
 const requests=[],request=w.request.bind(w)
 const retry=Promise.withResolvers()
 t.after(()=>retry.resolve())
 w.request=async(path,method,body)=>{
   if(method==='POST'&&path===(ai?'api/prompt':'api/prototypes')){
     requests.push(body)
     if(requests.length===1)throw Error('Fallo simulado')
     await retry.promise
     if(ai)return {data:{dispatched:true}}
   }
   return request(path,method,body)
 }
 const page=await panel(t,w)
 await page.mouse.click(1200,320,{button:'right'})
 await page.getByText('Nuevo frame aquí',{exact:true}).click()
 const dialog=page.getByRole('dialog',{name:'Nuevo frame'})
 await dialog.waitFor()
 await page.setViewportSize(ai?{width:320,height:720}:{width:820,height:340})
 const button=name=>dialog.getByRole('button',{name})
 if(ai)await dialog.getByRole('textbox',{name:'¿Qué quieres diseñar?'}).fill('Informe de ventas')
 else await button('Frame en blanco').click()
 const title=dialog.getByRole('textbox',{name:/Título/})
 await title.fill('Resumen')
 await button('Mobile').click()
 await button(/Estático/).click()
 await button(ai?'Crear y diseñar':'Crear frame').press('Enter')
 const alert=dialog.getByRole('alert')
 await alert.waitFor()
 assert.match(await alert.innerText(),ai?/iniciar el diseño/:/crear el frame/)
 assert.ok(await alert.evaluate(contrast)>=4.5)
 const again=button('Reintentar')
 assert.equal(await again.getAttribute('aria-describedby'),await alert.getAttribute('id'))
 await again.evaluate(el=>Promise.allSettled(el.getAnimations().map(a=>a.finished)))
 assert.ok(await again.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
 assert.ok(await again.evaluate(contrast,'outlineColor')>=3)
 assert.equal(await title.inputValue(),'Resumen')
 assert.equal(await button('Mobile').getAttribute('aria-pressed'),'true')
 assert.equal(await button(/Estático/).getAttribute('aria-pressed'),'true')
 for(const element of [alert,again])assert.ok(await element.evaluate(el=>{
   const r=el.getBoundingClientRect(),p=el.closest('.rq-panel').getBoundingClientRect()
   return r.top>=p.top-1&&r.bottom<=p.bottom+1&&r.right<=innerWidth&&r.left>=0
 }))
 await shot(page,ai?'error-ia':'error-creacion')
 await again.press('Enter')
 await button('Creando…').waitFor()
 await dialog.locator('form').evaluate(form=>form.requestSubmit())
 retry.resolve()
 await dialog.waitFor({state:'hidden'})
 assert.equal(requests.length,2)
 assert.deepEqual(requests[0],requests[1])
 if(!ai)assert.equal((await w.state()).prototypes.length,1)
})

test('Capturas consecutivas con el mismo ID de sección no comparten el estado de guardado',async t=>{
 const w=await workspace(t.name)
 const page=await panel(t,w)
 const button=name=>page.getByRole('button',{name,exact:true})
 const captures=[],saves=[]
 const release=Promise.withResolvers()
 t.after(()=>release.resolve())
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 // Hold only the first HTTP response. Do not monopolize the workspace queue.
 await page.route('**/rpc',async route=>{
   const {path,body}=route.request().postDataJSON()
   const reply=json=>route.fulfill({status:200,json})
   if(path==='api/references/extract'){
     captures.push(body)
     const extractionId='captura-'+captures.length
     return reply({data:{ok:true,extraction:{
       extractionId,hostname:new URL(body.url).hostname,pageTitle:'Agenda',
       fontFamilies:[],googleFontsUrls:[],paletteSummary:{tone:'light'},
       sections:[{sectionId:'uno',suggestedTitle:'Horarios',suggestedCategory:'hero',
         bbox:{width:1280,height:500},desktopImagePath:'horarios.jpg',
         metrics:{width:1280,height:500,paddingY:64,layoutType:'stack',fontFamilies:[]}}]
     }}})
   }
   if(path.startsWith('api/references/staging/'))return reply({
     raw:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
   })
   if(path==='api/references/save'){
     saves.push(body)
     if(saves.length===1)await release.promise
     return reply({data:{ok:true,reference:{id:'entrada-'+saves.length}}})
   }
   return route.continue()
 })
 await button('Biblioteca de referencias').click()
 await page.getByRole('button',{name:/Añadir (?:web|desde una web)/}).click()
 const url=page.getByRole('textbox',{name:'Enlace de la página'})
 const analyze=button('Analizar página')
 await button('Opciones de captura').click()
 const selector=page.getByRole('textbox',{name:'Selector CSS'})
 await selector.fill('#agenda')
 await page.getByRole('checkbox',{name:/Capturar móvil/}).check()
 await url.fill('uno.example')
 await url.press('Enter')
 const title=page.getByRole('textbox',{name:'Título de la sección'})
 await title.waitFor()
 assert.match(await title.inputValue(),/uno.example/)
 await title.fill('Solo horarios')
 await button('Guardar').click()
 await button('Guardando sección').waitFor()
 await url.fill('dos.example')
 await analyze.click()
 await page.waitForFunction(()=>document.querySelector('input[aria-label="Título de la sección"]')?.value.includes('dos.example'))
 const done=page.waitForResponse(r=>r.url().endsWith('/rpc')&&r.request().postDataJSON().path==='api/references/save')
 release.resolve()
 await done
 await page.locator('.rq-dock-top button').getByText('Sección guardada con blueprint en tu biblioteca',{exact:true}).waitFor()
 assert.equal(await button('Guardada').count(),0)
 await button('Guardar').click()
 await button('Guardada').waitFor()
 assert.deepEqual(captures.map(x=>[x.url,x.selector,x.includeMobile]),[
   ['https://uno.example','#agenda',true],['https://dos.example','#agenda',true]
 ])
 assert.deepEqual(saves.map(x=>[x.extractionId,x.sectionId,x.title]),[
   ['captura-1','uno','Solo horarios'],['captura-2','uno','dos.example — Horarios']
 ])
 assert.deepEqual(errors,[])
})

test('Campo de URL, acciones y foco caben de 320 a 1280 px',async t=>{
 const page=await panel(t,await workspace(t.name))
 await page.getByRole('button',{name:'Biblioteca de referencias'}).click()
 await page.getByRole('button',{name:/Añadir (?:web|desde una web)/}).click()
 const url=page.getByRole('textbox',{name:'Enlace de la página'})
 const action=page.getByRole('button',{name:'Analizar página'})
 const options=page.getByRole('button',{name:'Opciones de captura'})
 assert.ok(await action.isDisabled())
 await url.fill('https://estudio.example/agenda')
 for(const width of [320,390,768,1280]){
   await page.setViewportSize({width,height:760})
   await url.focus()
   await page.waitForFunction(()=>{
     const el=document.querySelector('#reference-url')
     const r=el.getBoundingClientRect()
     return r.left>=0&&r.right<=innerWidth&&!el.closest('aside').getAnimations().some(a=>a.playState==='running')
   })
   await url.press('Tab')
   await page.keyboard.press('Tab')
   assert.ok(await action.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
   assert.ok(await action.evaluate(contrastForButton)>=4.5)
   for(const control of [url,action,options]){
     const r=await control.boundingBox()
     assert.ok(r.width>40&&r.x>=0&&r.x+r.width<=width+1&&r.y>=0&&r.y+r.height<760,JSON.stringify({width,r}))
   }
   await options.hover()
   await shot(page,'url-'+width)
 }
 function contrastForButton(el){
   const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
   const light=color=>{
     ctx.fillStyle=color
     ctx.fillRect(0,0,1,1)
     const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
     return .2126*r+.7152*g+.0722*b
   }
   const style=getComputedStyle(el),fg=light(style.color),bg=light(style.backgroundColor)
   return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)
 }
})
