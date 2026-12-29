import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {recovery} from './recovery.mjs'
import {submit,review} from './review.mjs'
import {closeCaptureBrowser,detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'
const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-workspaces-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
function contrast(el,background){
 const shell=el.closest('.rq-shell'),old=shell.dataset.translucent
 const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
 function light(color){
   ctx.fillStyle=color
   ctx.fillRect(0,0,1,1)
   const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255)
     .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
   return .2126*r+.7152*g+.0722*b
 }
 const ratios=['true','false'].map(mode=>{
   shell.dataset.translucent=mode
   light(getComputedStyle(shell).backgroundColor)
   const bg=background==='drawer'
     ? getComputedStyle(el.closest('.rq-side-drawer').querySelector('.rq-dock-surface'),'::after')
     : getComputedStyle(el.closest(background))
   const l=light(bg.backgroundColor)
   const fg=light(getComputedStyle(el).color)
   return (Math.max(l,fg)+.05)/(Math.min(l,fg)+.05)
 })
 shell.dataset.translucent=old
 return Math.min(...ratios)
}
test('Comentarios: un servidor antiguo no activa el envío inmediato al restaurar el panel',async()=>{
 const w=await workspace('comments-legacy')
 const panelState=w.panelState.bind(w)
 w.panelState=async()=>{
   const state=await panelState()
   delete state.settings.version
   state.settings.autoRun=true
   return state
 }
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:813,height:474},reducedMotion:'reduce'})
   page.setDefaultTimeout(4500)
   await page.addInitScript(()=>localStorage.setItem('rq_auto_run','true'))
   const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
   const toggle=page.getByRole('switch',{name:'Enviar comentarios al instante'})
   const openSettings=async navigate=>{
     const synced=page.waitForResponse(r=>r.url().endsWith('/rpc')&&r.request().postDataJSON().path==='api/changes')
     const [response]=await Promise.all([navigate(),synced])
     assert.ok(response?.ok(),'La restauración debe cargar un documento nuevo')
     await page.getByRole('button',{name:'Ajustes y color'}).click()
     await page.getByRole('button',{name:/^Automatización/}).click()
   }
   await openSettings(()=>page.goto(url))
   assert.equal(await toggle.getAttribute('aria-checked'),'false')
   await toggle.hover()
   await page.keyboard.press('Tab')
   await toggle.focus()
   assert.ok(await toggle.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'))
   assert.ok(await page.getByText('Enviar comentarios al instante',{exact:true}).evaluate(contrast,'.os-squircle')>=4.5)
   if(process.env.RQ_PERF_SHOT){
     await page.waitForTimeout(350)
     await page.screenshot({path:process.env.RQ_PERF_SHOT+'-legacy.png'})
   }
   delete w.panelState
   const saved=page.waitForResponse(r=>r.url().endsWith('/rpc')&&r.request().postDataJSON().path==='api/settings')
   await toggle.press('Space')
   await saved
   // Recovery removes the token from the URL. Navigating to the hash again
   // keeps the old document and its open drawer, masking a failed restore.
   await openSettings(()=>page.reload())
   assert.equal(await toggle.getAttribute('aria-checked'),'true')
 }finally{await browser.close()}
})
test('Comentarios: guardar, editar, enviar uno o el lote y activar el envío inmediato',async()=>{
 const w=await workspace('comments-panel')
 const {id}=await w.save({title:'Bruma Café · Portada con un título muy largo',html:'<html><body><h1>Café</h1></body></html>',interactive:true})
 for(const body of ['Cambiar el titular','Revisar el pie'])await w.request('api/comments','POST',{body,prototypeId:id,x:25,y:40,anchorType:'artboard'})
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1024,height:720},reducedMotion:'reduce'})
   page.setDefaultTimeout(4500)
   await page.goto(await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8')))
   const button=name=>page.getByRole('button',{name,exact:true})
   const shot=async name=>{
     if(!process.env.RQ_PERF_SHOT)return
     await page.waitForTimeout(360)
     await page.screenshot({path:process.env.RQ_PERF_SHOT+'-'+name+'.png'})
   }
   const add=async body=>{
     await page.locator('iframe[data-prototype-id]').first().evaluate((el,prototypeId)=>{
       window.dispatchEvent(new MessageEvent('message',{source:el.contentWindow,
         data:{type:'rq:artboard-clicked',prototypeId,relX:230,relY:350}}))
     },id)
     await page.getByPlaceholder('Escribe un comentario…').fill(body)
   }
   await page.evaluate(()=>{
     window.sent=[]
     window.riquex.send=async text=>{
       if(window.rejectSend)throw Error('Cancelado')
       window.sent.push(text)
     }
   })
   await add('Ajustar espaciado')
   await button('Guardar en el lote').click()
   await page.locator('[aria-label="Comentarios"]').click()
   const batch=count=>button('Enviar lote ('+count+')')
   await batch(3).waitFor()
   assert.ok(await batch(3).evaluate(contrast,'button')>=4.5)
   assert.ok(await page.getByText('Pendiente',{exact:true}).first().evaluate(contrast,'span')>=4.5)
   assert.ok(await page.getByText('Cambiar el titular').evaluate(contrast,'.os-squircle')>=4.5)
   assert.equal(await page.evaluate(()=>window.sent.length),0)
   assert.equal(await page.getByText('Envío inmediato').count(),0)
   const edit=button('Editar comentario').first()
   await edit.hover()
   await page.keyboard.press('Tab')
   await edit.focus()
   assert.ok(await edit.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'))
   await shot('comments')
   await page.setViewportSize({width:320,height:680})
   await batch(3).hover()
   assert.ok(await batch(3).evaluate(el=>el.scrollWidth<=el.clientWidth))
   await shot('compact')
   await edit.click()
   const field=page.getByRole('textbox',{name:'Editar comentario'})
   await field.fill('Titular nuevo')
   assert.ok(await batch(3).isDisabled())
   await shot('editing')
   await field.press('Control+Enter')
   await field.waitFor({state:'detached'})
   await page.getByText('Titular nuevo',{exact:true}).waitFor()
   await button('Enviar a Codex').first().click()
   await batch(2).waitFor()
   await page.getByText('En proceso',{exact:true}).waitFor()
   assert.match(await page.evaluate(()=>window.sent[0]),/Titular nuevo/)
   await page.evaluate(()=>window.rejectSend=true)
   await batch(2).click()
   await page.getByText(/No se pudo enviar/).waitFor()
   await shot('retry')
   await page.evaluate(()=>window.rejectSend=false)
   await batch(2).click()
   await batch(2).waitFor({state:'detached'})
   const messages=await page.evaluate(()=>window.sent)
   assert.equal(messages.length,2)
   assert.doesNotMatch(messages[1],/Titular nuevo/)
   assert.match(messages[1],/Revisar el pie.*Ajustar espaciado/)
   await button('Cerrar comentarios').click()
   await page.setViewportSize({width:380,height:720})
   await button('Ajustes y color').click()
   await page.getByRole('button',{name:/^Automatización/}).click()
   const toggle=page.getByRole('switch',{name:'Enviar comentarios al instante'})
   assert.equal(await toggle.getAttribute('aria-checked'),'false')
   await shot('default')
   await toggle.click()
   await shot('automatic')
   await button('Cerrar ajustes').click()
   await add('Directo')
   await button('Enviar a Codex').click()
   await page.waitForFunction(()=>window.sent.length===3)
   await page.getByPlaceholder('Escribe un comentario…').waitFor({state:'detached'})
   assert.ok((await w.s.listComments()).every(c=>c.status==='in_progress'))
   assert.equal((await w.state()).settings.autoRun,true)
   await page.evaluate(()=>window.rejectSend=true)
   await add('Conservar si falla')
   await button('Enviar a Codex').click()
   await page.getByPlaceholder('Escribe un comentario…').waitFor({state:'detached'})
   assert.deepEqual((await w.s.listComments()).filter(c=>c.status==='pending').map(c=>c.body),['Conservar si falla'])
 }finally{await browser.close()}
})
test('Cabeceras al alejar el lienzo y eliminación múltiple desde el lienzo y Ajustes',async()=>{
 const w=await workspace('multiple')
 let x=0
 const frames=[]
 for(const [i,width] of [400,320,900,1440,2400].entries()){
   const title=['Café móvil','Café pequeño','Café tableta','Editorial','Conservar'][i]
   const html='<html><body style="background:#fff7dc"><h1>'+title+'</h1></body></html>'
   const {id}=await w.save({title,html})
   frames.push(await w.s.updatePrototype(id,{x,y:0,width,height:850,viewport:'custom'}))
   x+=width+150
 }
 w.focus=null
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
   page.setDefaultTimeout(5000)
   await page.addInitScript(()=>{window.rqView={x:70,y:210,zoom:.16}})
   const requests=[]
   page.on('request',r=>{
     if(r.url().endsWith('/rpc')&&r.postDataJSON().method==='DELETE')requests.push(r.postDataJSON().body.ids)
   })
   await page.goto(await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8')))
   const board=i=>page.locator('.react-flow__node[data-id="'+frames[i].id+'"]')
   const header=i=>board(i).locator('.rq-frame-header')
   const button=name=>page.getByRole('button',{name,exact:true})
   const shot=async label=>{
     if(process.env.RQ_PERF_SHOT)await page.screenshot({path:process.env.RQ_PERF_SHOT+'-'+label+'.png'})
   }
   await header(4).waitFor()
   for(const i of [4,3,2,1,0]){
     await header(i).hover()
     const box=await board(i).boundingBox(),tab=await header(i).boundingBox()
     assert.ok(tab.x>=box.x && tab.x+tab.width<=box.x+box.width+1,'Cabecera '+i+' dentro del frame')
     assert.ok(await header(i).getByRole('button',{name:'Acciones del frame'}).isVisible())
   }
   await header(0).getByRole('button',{name:'Probar prototipo'}).focus()
   await shot('headers')
   const click=(i,modifiers=[])=>board(i).click({position:{x:25,y:70},modifiers})
   await click(0)
   await click(1,['Control'])
   await page.keyboard.press('Delete')
   await button('Eliminar 2').waitFor()
   await page.waitForFunction(()=>document.activeElement?.textContent==='Cancelar')
   await page.keyboard.press('Escape')
   await button('Eliminar 2').waitFor({state:'hidden'})
   assert.deepEqual(requests,[])
   const first=await board(0).boundingBox(),last=await board(1).boundingBox()
   await page.keyboard.down('Shift')
   await page.mouse.move(first.x-15,first.y-45)
   await page.mouse.down()
   await page.mouse.move(last.x+last.width+10,last.y+last.height+10,{steps:6})
   await page.mouse.up()
   await page.keyboard.up('Shift')
   assert.equal(await page.locator('.react-flow__node.selected').count(),2)
   await page.mouse.click(last.x+25,last.y+70,{button:'right'})
   await button('Eliminar 2 frames').click()
   await page.getByRole('dialog').getByRole('button',{name:/Eliminar/}).click()
   await board(0).waitFor({state:'detached'})
   assert.equal(requests.length,1)
   assert.deepEqual(requests[0].sort(),frames.slice(0,2).map(p=>p.id).sort())
   await page.keyboard.press('Control+a')
   await page.keyboard.press('Backspace')
   await button('Eliminar 3').waitFor()
   await button('Cancelar').click()
   await page.setViewportSize({width:380,height:720})
   await button('Ajustes y color').click()
   await page.getByRole('button',{name:/^Frames y Sesión/}).click()
   const search=page.getByPlaceholder('Buscar frame…')
   await search.fill('Caféx')
   await search.press('Backspace')
   const all=page.getByRole('checkbox',{name:'Todos los resultados'})
   await all.press('Space')
   assert.ok(await all.evaluate(el=>el.checked&&getComputedStyle(el).outlineStyle!=='none'))
   assert.ok(await button('Eliminar (1)').evaluate(contrast,'drawer')>=4.5)
   await shot('filtered')
   await button('Eliminar (1)').click()
   await page.getByRole('dialog').getByRole('button',{name:'Eliminar'}).click()
   await board(2).waitFor({state:'detached'})
   await search.fill('')
   await page.setViewportSize({width:1024,height:768})
   await page.getByRole('checkbox',{name:'Seleccionar Editorial'}).check()
   assert.ok(await page.getByRole('checkbox',{name:'Seleccionar todos'}).evaluate(el=>el.indeterminate))
   await page.getByRole('checkbox',{name:'Seleccionar todos'}).check()
   await shot('checked')
   await button('Eliminar (2)').click()
   await button('Eliminar 2').click()
   await board(4).waitFor({state:'detached'})
   assert.equal((await w.state()).prototypes.length,0)
   assert.equal(requests.length,3)
 }finally{await browser.close()}
})
test('Lienzo: virtualización, altura estática, arrastre en grupo y edición',async()=>{
 const w=await workspace('viewport')
 const frames=[]
 for(let i=0;i<7;i++){
   const html='<!doctype html><html><body style="margin:0;background:#ebe9ff;color:#291d4d;font:24px system-ui"><main style="padding:36px;height:'+(i===5?1328:400)+'px"><h1>Proyecto '+i+'</h1></main></body></html>'
   const {id}=await w.save({title:'Proyecto '+i,html,interactive:i!==5})
   frames.push(await w.s.updatePrototype(id,{x:i===6?8000:i===5?2400:i%3*940,y:i>=3?780:0,width:800,height:600,viewport:'custom'}))
 }
 w.focus=null
 const selectedPrototypeIds=frames.slice(0,2).map(p=>p.id)
 await w.request('api/ui-context','POST',{conversationId:'codex',selectedPrototypeIds})
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce',deviceScaleFactor:.5})
   page.setDefaultTimeout(8000)
   const writes=[]
   page.on('request',request=>{
     if(request.url().endsWith('/rpc')&&request.postDataJSON().method==='PATCH')writes.push(request.postDataJSON().path)
   })
   await page.addInitScript(()=>{window.rqView={x:80,y:118,zoom:.4}})
   await page.goto(url)
   const board=i=>page.locator('.react-flow__node[data-id="'+frames[i].id+'"]')
   const documents=page.locator('iframe[data-prototype-id]')
   await board(5).locator('img').waitFor()
   await page.waitForFunction(()=>document.querySelectorAll('.rq-board img').length===2)
   assert.equal(await documents.count(),4)
   assert.equal(await board(6).locator('.rq-board').count(),0)
   assert.ok((await board(5).boundingBox()).height>540)
   const header=board(0).locator('.rq-frame-header')
   assert.equal(await header.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a),2.5)
   await header.getByRole('button',{name:'Probar prototipo'}).focus()
   assert.ok(await header.evaluate(el=>el.contains(document.activeElement)))
   assert.ok(await header.evaluate(el=>getComputedStyle(document.activeElement).outlineStyle!=='none'))
   assert.ok(await header.locator('.rq-tab-title').evaluate(contrast,'.rq-frame-header')>=4.5)
   if(process.env.RQ_PERF_SHOT)await page.screenshot({path:process.env.RQ_PERF_SHOT+'-wide.png'})
   const box=await board(0).boundingBox()
   await page.mouse.move(box.x+120,box.y+120)
   // A single visibility check after mouse.up misses frames hidden for one paint.
   const watch=await page.evaluateHandle(ids=>{
     const nodes=ids.map(id=>document.querySelector('.react-flow__node[data-id="'+id+'"]'))
     const frames=nodes.map(node=>node.querySelector('iframe'))
     const hidden=new Set()
     const observer=new MutationObserver(()=>{
       nodes.forEach((node,i)=>{
         if(getComputedStyle(node).visibility!=='visible'||!frames[i]?.isConnected)hidden.add(ids[i])
       })
     })
     for(const node of nodes)observer.observe(node,{attributes:true,attributeFilter:['style']})
     return {observer,hidden}
   },selectedPrototypeIds)
   await page.mouse.down()
   await page.mouse.move(box.x+140,box.y+130,{steps:6})
   assert.deepEqual(await watch.evaluate(({observer,hidden})=>{
     observer.disconnect()
     return [...hidden]
   }),[],'Los frames deben seguir visibles durante el arrastre')
   await watch.dispose()
   assert.deepEqual(writes,[])
   const delta=await board(0).evaluate(el=>{
     const {e,f}=new DOMMatrix(getComputedStyle(el).transform)
     return {x:e,y:f}
   })
   assert.ok(delta.x>0&&delta.y>0)
   const saved=page.waitForResponse(r=>r.url().endsWith('/rpc')&&r.request().postDataJSON().method==='PATCH')
   await page.mouse.up()
   await saved
   assert.deepEqual(writes,['api/positions'])
   for(const p of frames.slice(0,2)){
     const meta=await w.frame(p.id)
     assert.equal(meta.x,p.x+delta.x)
     assert.equal(meta.y,p.y+delta.y)
   }
   await page.keyboard.press('c')
   // Comment mode keeps static thumbnails until a specific frame is targeted.
   await board(5).locator('img').waitFor()
   assert.equal(await board(5).locator('iframe').count(),0)
   const thumbnail=await board(5).locator('.rq-frame-shell img').boundingBox()
   await page.mouse.move(thumbnail.x+52,thumbnail.y+60)
   await board(5).locator('iframe').contentFrame().getByRole('heading').waitFor()
   await page.keyboard.press('v')
   await page.getByRole('button',{name:'07 Proyecto 6'}).click()
   await board(6).locator('iframe').contentFrame().getByRole('heading').waitFor()
   await board(0).locator('.rq-board').waitFor({state:'detached'})
   await page.setViewportSize({width:380,height:720})
   await page.getByRole('button',{name:'07 Proyecto 6'}).click()
   await board(6).locator('.rq-frame-header').waitFor()
   if(process.env.RQ_PERF_SHOT)await page.screenshot({path:process.env.RQ_PERF_SHOT+'-narrow.png'})
 }finally{await browser.close()}
})
test('Panel: foco modal, nombres accesibles y espacio para escribir en 320 px',async()=>{
 const w=await workspace('panel-accessibility')
 await w.save({title:'Prueba',html:'<!doctype html><html><body><h1>Prueba</h1></body></html>'})
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
   page.setDefaultTimeout(8000)
   await page.goto(url)
   await page.getByRole('button',{name:'Ajustes y color'}).click()
   await page.getByRole('slider',{name:'Tono',exact:true}).waitFor()
   await page.getByRole('slider',{name:'Intensidad tonal'}).waitFor()
   const restore=page.getByRole('button',{name:'Obtener color dominante'})
   assert.equal(await restore.count(),0)
   const photo=await page.evaluate(()=>{
     const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
     ctx.fillStyle='#27ac87'
     ctx.fillRect(0,0,canvas.width,canvas.height)
     return canvas.toDataURL().split(',')[1]
   })
   await page.locator('input[type=file][accept*="image/webp"]').first().setInputFiles({
     name:'fondo.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64')
   })
   await restore.waitFor()
   const hue=page.getByRole('slider',{name:'Tono',exact:true})
   const dominant=await hue.inputValue()
   await hue.press('End')
   assert.equal(await hue.inputValue(),'359')
   await restore.click()
   assert.equal(await hue.inputValue(),dominant)
   await page.getByRole('button',{name:'Quitar',exact:true}).click()
   await restore.waitFor({state:'hidden'})
   await page.getByRole('button',{name:'Cerrar ajustes'}).click()
   await page.locator('.rq-side-drawer').waitFor({state:'hidden'})
   await page.mouse.click(1200,320,{button:'right'})
   await page.getByText('Nuevo frame aquí',{exact:true}).click()
   const dialog=page.getByRole('dialog',{name:'Nuevo frame'})
   await dialog.waitFor()
   const cancel=dialog.getByRole('button',{name:'Cancelar'})
   const close=dialog.getByRole('button',{name:'Cerrar nuevo frame'})
   await cancel.focus()
   await page.keyboard.press('Tab')
   assert.ok(await close.evaluate(el=>el===document.activeElement))
   await page.keyboard.press('Shift+Tab')
   assert.ok(await cancel.evaluate(el=>el===document.activeElement))
   await page.keyboard.press('Escape')
   await dialog.waitFor({state:'hidden'})
   await page.setViewportSize({width:320,height:720})
   await page.getByRole('button',{name:/Escribir a Codex/}).press('Enter')
   const field=page.getByRole('textbox',{name:'Instrucciones para Codex'})
   await field.fill('Una prueba')
   await page.waitForFunction(()=>{
     const el=document.querySelector('.rq-composer-input')
     const box=el.getBoundingClientRect()
     const dock=el.closest('.rq-dock-bottom').getBoundingClientRect()
     return box.width>0 && box.left>=dock.left && box.right<=dock.right
   })
   assert.equal(await page.locator('.rq-clock[data-compact=true]').isVisible(),false)
 }finally{await browser.close()}
})
test('Panel: los indicadores solo se animan al cambiar su propio valor',async()=>{
 const w=await workspace('panel-controls')
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'})
   page.setDefaultTimeout(8000)
   await page.goto(url)
   const button=name=>page.getByRole('button',{name})
   const drawer=page.locator('.rq-side-drawer')
   const dialog=page.getByRole('dialog',{name:'Nuevo frame'})
   await page.evaluate(()=>{
     window.stretches=[]
     document.addEventListener('animationstart',event=>{
       if(['rq-stretch-x','rq-option-stretch'].includes(event.animationName))
         window.stretches.push(event.target.closest('[role="group"], [role="switch"]').ariaLabel)
     })
   })
   const expectStretches=async(...expected)=>{
     // Chromium can dispatch animationstart after two paint callbacks.
     // Keep the entire event list so a duplicate or unrelated start fails too.
     if(expected.length)await page.waitForFunction(()=>window.stretches.length>0)
     const actual=await page.evaluate(()=>new Promise(resolve=>{
       requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(window.stretches.splice(0))))
     }))
     assert.deepEqual(actual,expected)
   }
   await button('Ajustes y color').click()
   const toggle=page.getByRole('switch',{name:'Interfaz translúcida'})
   await toggle.waitFor()
   await button(/Canvas Gelatina/).click()
   await button(/Apariencia Color/).click()
   await expectStretches()
   const checked=await toggle.getAttribute('aria-checked')
   await toggle.press('Space')
   await expectStretches('Interfaz translúcida')
   assert.equal(await toggle.getAttribute('aria-checked'),String(checked!=='true'))
   // Freeze the spring at its overshoot and check the join against the canvas edge.
   const edge=await drawer.evaluate(el=>{
     el.style.setProperty('--rq-drawer-x','-1.15%','important')
     const delta=el.querySelector('.rq-dock-surface').getBoundingClientRect().right-el.parentElement.getBoundingClientRect().right
     el.style.removeProperty('--rq-drawer-x')
     return {delta,filter:getComputedStyle(el).backdropFilter}
   })
   assert.ok(edge.delta>=0 && edge.delta<=1.1,JSON.stringify(edge))
   assert.equal(edge.filter,'none')
   await button(/Frames y Sesión/).click()
   await button(/^Nuevo$/).click()
   await dialog.waitFor()
   await drawer.waitFor({state:'hidden'})
   await expectStretches()
   const row=dialog.getByRole('group',{name:'Modo de creación'})
   const top=(await row.boundingBox()).y
   await button('Frame en blanco').click()
   await expectStretches('Modo de creación')
   assert.ok(Math.abs((await row.boundingBox()).y-top)<1)
   for(const group of await dialog.getByRole('group').all()){
     const aligned=await group.evaluate(el=>{
       const fill=el.querySelector('.rq-option-fill')
       const pill=fill.getBoundingClientRect()
       const option=el.querySelector('button[aria-pressed=true]').getBoundingClientRect()
       const style=getComputedStyle(fill)
       return style.clipPath.startsWith('inset(')
         && [...el.querySelectorAll('button')].every(button=>
           getComputedStyle(button).mixBlendMode==='normal' && getComputedStyle(button).fontWeight===style.fontWeight)
         && Math.abs(pill.top+pill.height/2-option.top-option.height/2)<1
     })
     assert.ok(aligned)
   }
   await button('Mobile').click()
   await expectStretches('Viewport')
   await dialog.getByRole('textbox',{name:'Título'}).fill('Frame temporal')
   await button('Crear frame').click()
   await dialog.waitFor({state:'hidden'})
   const [frame]=(await w.state()).prototypes
   assert.equal(frame.viewport,'mobile')
   await button(/^(Play|Probar prototipo)$/).click()
   await button(/Mobile \(390/).waitFor()
   await expectStretches()
   await button(/Tablet \(768/).click()
   await expectStretches('Viewport del reproductor')
 }finally{await browser.close()}
})
test('Islas líquidas espera al diseño y se retira al publicar sin recargarlo',async()=>{
 const w=await workspace('liquid-islands')
 const {id}=await w.begin({action:'create',title:'Vista previa'})
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({reducedMotion:'no-preference'})
   page.setDefaultTimeout(8000)
   await page.goto(url)
   await page.getByText('IA generando diseño del frame…').waitFor()
   const islands=page.locator('.rq-liquid-islands')
   assert.equal(await islands.count(),0)
   let release
   const waiting=new Promise(resolve=>{release=resolve})
   await page.route('**/rpc',async route=>{
     const {path,body}=route.request().postDataJSON()
     if(path==='preview/'+id && body.artboard)await waiting
     return route.continue()
   })
   w.inspectDraft=async()=>({findings:[],screenshots:[]})
   const result=await submit(w,{id,html:'<h1>Vista del borrador</h1>'})
   const {ticket}=JSON.parse(result.content[0].text)
   await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
   await page.getByText('Preparando la vista previa…').waitFor()
   assert.equal(await islands.count(),0)
   release()
   await islands.waitFor()
   const frame=page.locator('iframe[data-prototype-id="'+id+'"]')
   await frame.contentFrame().getByText('Vista del borrador').waitFor()
   assert.equal(await frame.getAttribute('data-revealed'),'true')
   await frame.evaluate(el=>el.dataset.mounted='yes')
   await review(w,{id,ticket,action:'finish'})
   await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
   await islands.waitFor({state:'detached'})
   await page.getByRole('button',{name:/^Revisar( y corregir)?$/}).waitFor()
   assert.equal(await frame.getAttribute('data-mounted'),'yes')
 }finally{await browser.close()}
})
test('Workspaces: 20 frames, navegación, vista previa y búsqueda',async()=>{
 const w=await workspace('rail')
 for(let i=1;i<=20;i++)await w.save({title:'Paisaje '+i,html:'<!doctype html><html><body style="background:hsl('+i*25+' 75% 80%);display:grid;place-items:center;height:100vh;margin:0;font-size:52px;color:midnightblue"><h1>Paisaje '+i+'</h1></body></html>'})
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1200,height:780},reducedMotion:'no-preference'})
   page.setDefaultTimeout(8000)
   const errors=[]
   page.on('pageerror',error=>errors.push(error.message))
   await page.goto(url)
   const nav=page.getByRole('navigation',{name:'Navegación entre frames'})
   const active=nav.locator('[aria-current=true]')
   const overview=nav.getByRole('button',{name:'Vista general de frames'})
   await overview.waitFor()
   assert.equal(await nav.getByRole('button').count(),8)
   await overview.click()
   const search=page.getByRole('searchbox').or(page.getByRole('textbox',{name:'Buscar frame'}))
   const tray=page.getByRole('dialog')
   assert.equal(await tray.locator('button[aria-current]').count(),5)
   assert.ok((await tray.boundingBox()).y>400)
   const lens=tray.getByRole('button',{name:'Buscar frame'})
   assert.equal(await search.count(),0)
   assert.equal(await lens.innerText(),'')
   assert.equal(await lens.locator('svg').count(),1)
   assert.equal(await tray.getByRole('search').evaluate(el=>el.offsetWidth),46)
   await lens.click()
   await page.waitForFunction(()=>document.querySelector('dialog [role=search]').offsetWidth>=317)
   assert.ok(await search.evaluate(el=>el===document.activeElement))
   const typography=await search.evaluate(el=>{
     const css=getComputedStyle(el,'::placeholder')
     return [css.fontFamily,css.fontWeight,css.fontSize,document.fonts.check(css.fontWeight+' '+css.fontSize+' "Google Sans Flex"')]
   })
   assert.match(typography[0],/Google Sans Flex/)
   assert.deepEqual(typography.slice(1),['400','14px',true])
   const field=await tray.getByRole('search').boundingBox()
   const boundsSearch=await tray.boundingBox()
   assert.equal(Math.round(field.height),46)
   assert.ok(field.width<boundsSearch.width/2)
   assert.ok(Math.abs(field.x+field.width/2-boundsSearch.x-boundsSearch.width/2)<1)
   assert.ok((await search.boundingBox()).y>(await tray.locator('button[aria-current]').first().boundingBox()).y)
   await page.waitForFunction(()=>document.querySelector('dialog > div')?.getAnimations().length===0)
   await search.press('Escape')
   await search.waitFor({state:'hidden'})
   await lens.click()
   await search.fill('Paisaje 11')
   await tray.getByRole('button',{name:'Contraer búsqueda'}).click()
   assert.equal(await tray.locator('button[aria-current]').count(),5)
   await lens.press('Escape')
   await page.waitForFunction(()=>{
     const panel=document.querySelector('dialog[open] > div')
     return panel && panel.getBoundingClientRect().height < panel.offsetHeight * .85
   })
   await tray.waitFor({state:'hidden'})
   await overview.click()
   await page.mouse.click(400,100)
   await tray.waitFor({state:'hidden'})
   await overview.click()
   await tray.getByRole('button',{name:'Cerrar vista general'}).click()
   await tray.waitFor({state:'hidden'})
   await overview.click()
   await lens.click()
   const camera=()=>page.locator('.react-flow__viewport').first().evaluate(el=>el.style.transform)
   await page.setViewportSize({width:1399,height:1366})
   const originalCamera=await camera()
   await search.fill('Paisaje 10')
   await search.press('Enter')
   await nav.getByText('10/20').waitFor()
   await tray.waitFor({state:'hidden'})
   const player=page.locator('iframe[data-player-prototype-id]')
   assert.equal(await player.count(),0)
   await page.waitForFunction(()=>{
     const frame=document.querySelector('.react-flow__node.selected')?.getBoundingClientRect()
     const canvas=document.querySelector('.react-flow').getBoundingClientRect()
     return frame && Math.abs(frame.width/canvas.width-.85)<.005 && Math.abs((frame.y+frame.height/2-canvas.y)/canvas.height-.405)<.005 && Math.abs(frame.x+frame.width/2-canvas.x-canvas.width/2)<3
   })
   assert.notEqual(await camera(),originalCamera, 'zoom')
   if(process.env.RQ_FOCUS)await page.screenshot({path:process.env.RQ_FOCUS})
   await page.setViewportSize({width:1200,height:780})
   const peek=nav.getByRole('tooltip')
   // ResizeObserver recomputes the rail slots after the viewport change.
   await page.mouse.move(520,340)
   await peek.waitFor({state:'detached'})
   await active.evaluate(async button=>{
     await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
     await Promise.allSettled(button.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished))
   })
   // Chromium can composite the whole entry between two main-thread
   // samples. Slow only this animation in the test, leaving timers intact.
   const timeline=await page.context().newCDPSession(page)
   try{
     await timeline.send('Animation.setPlaybackRate',{playbackRate:.25})
     await Promise.all([
       page.waitForFunction(()=>{
         const el=document.querySelector('nav [role="tooltip"]')
         const width=el?.getBoundingClientRect().width
         return width>0&&width<el.offsetWidth&&Number(getComputedStyle(el).opacity)>0
       }),
       active.hover()
     ])
     await peek.getByText('Paisaje 10',{exact:true}).waitFor()
     await page.waitForFunction(()=>document.querySelector('nav [role="tooltip"]')?.getBoundingClientRect().width>=195)
   }finally{
     await timeline.send('Animation.setPlaybackRate',{playbackRate:1})
     await timeline.detach()
   }
   await nav.locator('img').waitFor()
   assert.ok((await nav.locator('img').getAttribute('src')).startsWith('data:image/webp'))
   await nav.locator('img').evaluate(img=>img.decode())
   assert.ok(await nav.locator('img').evaluate(img=>img.clientWidth<=img.parentElement.clientWidth && img.clientHeight<=img.parentElement.clientHeight))
   if(process.env.RQ_RAIL_SHOT)await page.screenshot({path:process.env.RQ_RAIL_SHOT,clip:{x:0,y:200,width:310,height:400}})
   await page.mouse.move(520,340)
   await peek.waitFor({state:'detached'})
   await active.hover()
   await page.mouse.wheel(0,100)
   await nav.getByText('11/20').waitFor()
   await page.waitForFunction(()=>{
     const r=document.querySelector('.react-flow__node.selected')?.getBoundingClientRect()
     return r && r.height>565 && r.bottom<660 && Math.abs(r.x+r.width/2-622)<2
   })
   await active.press('ArrowUp')
   await nav.getByText('10/20').waitFor()
   await overview.click()
   await lens.click()
   await search.fill('Paisaje 20')
   await tray.getByRole('button',{name:/Paisaje 20$/}).click()
   await nav.getByText('20/20').waitFor()
   await active.press('ArrowDown')
   assert.equal(await overview.innerText(),'20/20')
   await active.click()
   await page.keyboard.press('i')
   await page.locator('iframe[data-player-prototype-id]').last().contentFrame().getByRole('heading',{name:'Paisaje 20'}).waitFor()
   await page.getByText('Salir',{exact:true}).first().waitFor()
   await nav.getByRole('button',{name:'19 Paisaje 19'}).click()
   await nav.getByText('19/20').waitFor()
   await overview.click()
   const modal=page.getByRole('dialog')
   const cards=modal.locator('button[aria-current]')
   assert.equal(await cards.count(),5)
   const selected=modal.locator('[aria-current=true]')
   await selected.locator('img').waitFor()
   assert.match(await selected.getAttribute('aria-label'),/Paisaje 19$/)
   await page.waitForFunction(()=>document.querySelectorAll('dialog img').length===5)
   const shell=await page.locator('aside').first().evaluate(el=>getComputedStyle(el).backgroundColor)
   const panel=modal.locator(':scope > div').first()
   assert.equal(await panel.evaluate(el=>getComputedStyle(el).backgroundColor),shell)
   const bounds=await panel.boundingBox()
   assert.ok(Math.abs(bounds.y+bounds.height-769)<2)
   if(process.env.RQ_CAROUSEL){
     const capture=async path=>{
       await page.waitForFunction(()=>document.querySelector("dialog > div").getBoundingClientRect().height>230)
       await page.screenshot({path,animations:"disabled",clip:{x:72,y:510,width:1100,height:270}})
     }
     await capture(process.env.RQ_CAROUSEL)
     await lens.click()
     await page.waitForFunction(()=>document.querySelector('dialog [role=search]').offsetWidth>=317)
     await capture(process.env.RQ_CAROUSEL.replace('.png','-open.png'))
     await search.press('Escape')
   }
   await lens.press('ArrowLeft')
   assert.match(await selected.getAttribute('aria-label'),/Paisaje 18$/)
   await cards.first().click()
   await nav.getByText('16/20').waitFor()
   await overview.click()
   await lens.click()
   await search.fill('Paisaje 12')
   await search.press('Enter')
   await nav.getByText('12/20').waitFor()
   await page.getByText('Salir',{exact:true}).first().click()
   await player.waitFor({state:'detached'})
   assert.equal(await player.count(),0)
   await page.setViewportSize({width:820,height:540})
   await page.waitForFunction(()=>document.querySelectorAll('nav[aria-label="Navegación entre frames"] button').length<8)
   assert.ok(await overview.isVisible())
   await page.route('**/rpc',async route=>{
     const {path}=route.request().postDataJSON()
     if(path.endsWith('/thumbnail'))return route.fulfill({json:{error:'Captura no disponible'}})
     return route.continue()
   })
   await page.reload()
   await overview.click()
   await page.waitForFunction(()=>document.querySelectorAll('dialog iframe').length===3)
   for(let i=0;i<3;i++)await cards.nth(i).frameLocator('iframe').getByRole('heading').waitFor()
   if(process.env.RQ_FALLBACK)await page.screenshot({path:process.env.RQ_FALLBACK})
   await lens.click()
   await search.fill('Paisaje 12')
   await tray.frameLocator('iframe').getByRole('heading',{name:'Paisaje 12'}).waitFor()
   await tray.getByRole('button',{name:/Paisaje 12$/}).click()
   await nav.getByText('12/20').waitFor()
   assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
