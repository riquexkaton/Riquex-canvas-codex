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
