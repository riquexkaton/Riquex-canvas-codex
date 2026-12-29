import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {recovery} from './recovery.mjs'
import {closeCaptureBrowser,detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'

const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-drawer-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)

test('Comentarios: la última fila cabe, recibe el foco y abre el hilo en un panel bajo',async t=>{
 const w=await workspace('short-drawer')
 const {id}=await w.save({title:'Portada del catálogo',html:'<h1>Marzo</h1>'})
 for(let i=1;i<=12;i++)await w.request('api/comments','POST',{
   prototypeId:id,body:'Revisar el bloque '+i,x:32+i*30,y:40,anchorType:'artboard'
 })
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:820,height:340},reducedMotion:'reduce'})
 page.setDefaultTimeout(6000)
 const shot=async name=>{
   if(process.env.RQ_PERF_SHOT)await page.screenshot({path:process.env.RQ_PERF_SHOT+'-'+name+'.png'})
 }
 await page.goto(await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8')))
 const drawer=page.locator('.rq-dock-top')
 const toggle=page.locator('[aria-label="Comentarios"]')
 const close=drawer.getByTitle('Cerrar comentarios')
 const texts=drawer.getByText(/^Revisar el bloque \d+$/)
 await toggle.press('Enter')
 await texts.nth(11).waitFor()
 const body=await texts.last().textContent()
 const scrollToEnd=async()=>{
   await texts.last().evaluate(el=>{
     for(let node=el.parentElement;node;node=node.parentElement){
       if(getComputedStyle(node).overflowY==='auto'){
         node.scrollTop=node.scrollHeight
         return
       }
     }
     throw Error('La lista no tiene un área de desplazamiento')
   })
   await page.waitForTimeout(400)
 }
 const visible=async()=>{
   const last=await texts.last().boundingBox()
   const area=await drawer.boundingBox()
   assert.ok(area.y>=0&&last.y>=area.y)
   assert.ok(last.y+last.height<=Math.min(area.y+area.height,page.viewportSize().height-12),JSON.stringify({last,area}))
   assert.ok(await texts.last().evaluate(el=>{
     const {x,y,width,height}=el.getBoundingClientRect()
     return !!el.closest('button')&&document.elementFromPoint(x+width/2,y+height/2)?.closest('button')===el.closest('button')
   }))
 }
 await scrollToEnd()
 await shot('short')
 await visible()
 const rows=drawer.getByRole('button',{name:/^Abrir comentario/})
 assert.equal(await rows.count(),12)
 await close.focus()
 for(let i=0;i<65;i++){
   await page.keyboard.press('Tab')
   if(await rows.last().evaluate(el=>el===document.activeElement))break
 }
 assert.ok(await rows.last().evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
 await visible()
 await shot('short-focus')
 for(const [width,height] of [[320,340],[320,720],[1280,800],[820,340]]){
   await page.setViewportSize({width,height})
   await scrollToEnd()
   await visible()
   assert.ok(await rows.last().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
   await shot('list-'+width+'-'+height)
 }
 await page.keyboard.press('Enter')
 await close.waitFor({state:'detached'})
 const input=page.getByPlaceholder('Responder en este hilo…')
 await input.waitFor()
 assert.ok(await input.evaluate(el=>el===document.activeElement))
 await page.getByText(body,{exact:true}).first().waitFor()
 assert.ok((await w.s.listComments()).every(c=>c.status==='pending'))
 await page.keyboard.press('Escape')
 assert.ok(await toggle.evaluate(el=>el===document.activeElement))
 await toggle.press('Enter')
 await close.waitFor()
 await close.press('Escape')
 await close.waitFor({state:'detached'})
 assert.ok(await toggle.evaluate(el=>document.activeElement===el))

 // A long thread must leave the toolbar and reply field in reach as well.
 await page.setViewportSize({width:320,height:340})
 const long='Comprobar la legibilidad en la cabecera y el pie del catálogo. '.repeat(18)
 const item=(await w.s.listComments()).find(c=>c.body===body)
 await w.request('api/comments/'+item.id,'PATCH',{body:long})
 await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
 await toggle.press('Enter')
 await drawer.getByRole('button',{name:/Abrir comentario.*legibilidad/}).press('Enter')
 await input.waitFor()
 await input.fill('Revisar en todas las páginas del catálogo.')
 await page.waitForTimeout(550)
 const thread=page.getByRole('dialog',{name:'Hilo de comentarios'})
 const rect=await thread.boundingBox()
 assert.ok(rect.x>=56&&rect.y>=12&&rect.x+rect.width<=308&&rect.y+rect.height<=284,JSON.stringify(rect))
 assert.ok(await input.evaluate(el=>{
   const r=el.getBoundingClientRect()
   return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el
 }))
 await shot('long-thread')
 await input.press('Escape')
 await thread.waitFor({state:'detached'})
})
