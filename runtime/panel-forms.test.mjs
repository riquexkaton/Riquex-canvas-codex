import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {recovery} from './recovery.mjs'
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
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role=listbox],dialog[open] > div,.rq-panel')).every(el=>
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
   light(getComputedStyle(el.closest('.rq-panel,.rq-floating-menu')).backgroundColor)
   const bg=light(getComputedStyle(el).backgroundColor),fg=light(getComputedStyle(el)[foreground])
   return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)
 })
 shell.dataset.translucent=old
 return Math.min(...ratios)
}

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
