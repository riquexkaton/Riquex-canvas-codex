import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {DEFAULT_CANVAS_SETTINGS} from '../packages/shared/dist/index.js'
import {detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'
import {recovery} from './recovery.mjs'
import {startManualReview,review} from './review.mjs'

const root=await mkdtemp(join(tmpdir(),'rq-reset-'))
process.env.RIQUEX_CODEX_DATA=root
const {workspace}=await import('./core.mjs')
const html='<html><body>Prueba</body></html>'
test.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}))

test('Restablecimiento confirmado, limitado a los datos de Riquex en todas las conversaciones',async()=>{
 const a=await workspace('uno'),b=await workspace('dos')
 const separate=await (await import('./core.mjs?other-server')).workspace('tres')
 await separate.save({title:'Otra instancia',html})
 const p=await a.save({title:'Prueba',html})
 const other=await b.save({title:'Otra conversación',html})
 await b.request('api/settings','PATCH',{jelly:48,accentHue:80,translucentUI:true,developerMode:true})
 await b.request('api/ui-context','POST',{conversationId:'codex',selectedPrototypeIds:[other.id]})
 await b.request('api/comments','POST',{body:'Cambiar',prototypeId:other.id,x:10,y:24,anchorType:'artboard'})
 const {ticket}=await startManualReview(b,other.id,html,'report',{findings:[]},false)
 const old=await b.changes('')
 await a.request('api/references/config','PATCH',{useCuratedReferences:true})
 await a.request('api/prototypes/'+p.id+'/export','POST')
 await writeFile(join(root,'exports','personal.html'),'externo')
 await writeFile(join(root,'background.webp'),'fondo')
 await mkdir(join(root,'dependencies'))
 await writeFile(join(root,'dependencies','a'.repeat(64)+'.bundle'),'cache')
 await writeFile(join(root,'references','items','demo'),'ref')
 await writeFile(join(root,'ajeno.txt'),'externo')
 for(const [method,body] of [['GET',{confirm:true}],['POST',{}],['POST',{confirm:'true'}]]){
   await assert.rejects(a.run(()=>a.request('api/reset',method,body)),/Confirma/)
 }
 assert.equal(await a.html(p.id),html)
 const reset=()=>a.run(()=>a.request('api/reset','POST',{confirm:true,_resetId:a.resetId}))
 const {data:{resetId,cleanupPending}}=await reset()
 assert.equal(cleanupPending,false)
 assert.ok(resetId)
 await separate.run(()=>separate.request('api/state'))
 assert.equal(separate.resetId,resetId)
 assert.equal(separate.focus,null)
 assert.equal((await b.changes(old.revision)).data.state.resetId,resetId)
 await assert.rejects(b.request('api/settings','PATCH',{_resetId:'',accentHue:34}),/restablecido/)
 await assert.rejects(review(b,{id:other.id,ticket,action:'finish'}),/inexistente/)
 for(const w of [a,b,separate]){
   const state=(await w.request('api/state')).data
   assert.deepEqual(state.prototypes,[])
   assert.deepEqual(state.comments,[])
   assert.deepEqual(state.references,[])
   assert.deepEqual(state.selection,{})
   assert.deepEqual(state.settings,DEFAULT_CANVAS_SETTINGS)
   assert.equal(state.useCuratedReferences,false)
   assert.equal(state.backgroundVersion,'')
 }
 assert.deepEqual(await readdir(join(root,'exports')),['personal.html'])
 assert.deepEqual(await readdir(join(root,'dependencies')),[])
 assert.equal(await readFile(join(root,'ajeno.txt'),'utf8'),'externo')
 await assert.rejects(readFile(join(root,'references','items','demo')),{code:'ENOENT'})
 assert.equal((await a.save({title:'Prueba',html})).id,p.id)
 const locked=join(root,'.reset-'+resetId)
 await mkdir(locked)
 await writeFile(join(locked,'0'),'pendiente')
 assert.notEqual((await reset()).data.resetId,resetId)
 await assert.rejects(readdir(locked),{code:'ENOENT'})
})

test('Panel: cancelar, confirmar y volver a empezar sin borrar claves ajenas',async()=>{
 const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
 const w=await workspace('panel')
 await w.save({title:'Borrador',html})
 await w.request('api/settings','PATCH',{accentHue:44,translucentUI:true,showNeko:false})
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
   page.setDefaultTimeout(6000)
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(url)
   await page.waitForFunction(()=>localStorage.rq_accent_hue==='44')
   const other=await workspace('segundo panel')
   const second=await browser.newPage({viewport:{width:768,height:580}})
   await second.goto(await recovery(other,await readFile(new URL('./canvas.html',import.meta.url),'utf8')))
   await second.waitForFunction(()=>localStorage.rq_accent_hue==='44')
   await second.evaluate(()=>{localStorage.rq_neko_known_pick='1'})
   await page.evaluate(()=>{
     localStorage.rq_neko_known_move='1'
     localStorage.rq_neko_known_free='ajeno'
     localStorage.rq_translucent_rail='true'
   })
   const button=name=>page.getByRole('button',{name})
   const dialog=page.getByRole('dialog',{name:'¿Restablecer Riquex Canvas?'})
   await button('Ajustes y color').click()
   await button(/^Restablecer/).click()
   const entry=button('Restablecer Riquex Canvas')
   const cancel=button('Cancelar')
   await entry.press('Enter')
   await dialog.waitFor()
   assert.ok(await cancel.evaluate(el=>el===document.activeElement))
   await page.keyboard.press('Escape')
   await dialog.waitFor({state:'hidden'})
   assert.ok(await entry.evaluate(el=>el===document.activeElement))
   await page.setViewportSize({width:320,height:640})
   await entry.click()
   await cancel.click()
   assert.equal((await w.state()).prototypes.length,1)
   await entry.click()
   assert.ok(await dialog.evaluate(el=>el.scrollWidth===el.clientWidth))
   let resume
   const paused=new Promise(resolve=>{resume=resolve})
   await page.route('**/rpc',async route=>{
     if(route.request().postDataJSON().path!=='api/reset')return route.continue()
     await paused
     await route.fulfill({json:{error:'Operación en curso. Inténtalo de nuevo.'}})
   })
   await button('Borrar todo').click()
   await button('Borrando…').waitFor()
   assert.ok(await cancel.isDisabled())
   await page.keyboard.press('Escape')
   await page.waitForTimeout(250) // Let the reduced-motion drawer exit finish if Escape leaked.
   assert.ok(await dialog.isVisible())
   resume()
   await dialog.getByRole('alert').waitFor()
   assert.equal((await w.state()).prototypes.length,1)
   await page.unroute('**/rpc')
   await button('Borrar todo').click()
   await button('Riquex Canvas se ha restablecido.').waitFor()
   await page.waitForFunction(()=>localStorage.rq_accent_hue==='290')
   assert.deepEqual(await page.evaluate(()=>[localStorage.rq_neko_known_move,localStorage.rq_neko_known_free,localStorage.rq_translucent_rail]),[undefined,'ajeno',undefined])
   assert.equal((await w.state()).prototypes.length,0)
   await second.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
   await second.waitForFunction(()=>localStorage.rq_accent_hue==='290' && !localStorage.rq_neko_known_pick)
   await button('Ajustes y color').click()
   assert.equal(await page.getByRole('slider',{name:'Tono',exact:true}).inputValue(),'290')
   assert.equal(await page.getByRole('switch',{name:'Interfaz translúcida'}).getAttribute('aria-checked'),'false')
   assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
