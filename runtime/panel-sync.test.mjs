import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {recovery} from './recovery.mjs'
import {closeCaptureBrowser,detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'

const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-panel-sync-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const contextPath='api/ui-context'
const matches=path=>r=>r.url().endsWith('/rpc')&&r.request().postDataJSON().path===path
const saved={conversationId:'codex',selectedPrototypeIds:['ejemplar'],pinnedReferenceIds:['r1'],
 referenceMode:'inspire',promptViewport:'mobile',promptInteractive:false}

async function panel(t,{selection=saved,width=1280}={}){
 const w=await workspace(t.name)
 await w.save({title:'Ejemplar',html:'<h1>Prueba</h1>'})
 const original=w.panelState.bind(w)
 w.panelState=async()=>({...await original(),references:[{id:'r1',title:'Editorial'}]})
 await w.request(contextPath,'POST',selection)
 const url=await recovery(w,await readFile(new URL('./canvas.html',import.meta.url),'utf8'))
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'})
 page.setDefaultTimeout(6500)
 const sent=[]
 page.on('request',r=>{
   if(r.url().endsWith('/rpc')){
     const {path,body:{_resetId,...body}}=r.postDataJSON()
     if(path===contextPath)sent.push(body)
   }
 })
 const synced=page.waitForResponse(matches(contextPath))
 await page.goto(url)
 await synced
 const button=name=>page.getByRole('button',{name,exact:true})
 const field=page.getByRole('textbox',{name:'Instrucciones para Codex'})
 const open=async()=>{
   await field.waitFor({state:'detached'})
   await page.keyboard.press('/')
   await field.waitFor()
 }
 return {w,page,button,field,open,sent}
}

test('El primer contexto recupera selección, referencias y preferencias válidas incluso en panel estrecho',async t=>{
 const {w,page,button,open,sent}=await panel(t,{width:380,selection:{...saved,
   selectedPrototypeIds:['borrado','ejemplar'],pinnedReferenceIds:['r1','borrada']}})
 assert.deepEqual(sent,[saved])
 const synced=page.waitForResponse(matches(contextPath))
 await page.reload()
 await synced
 assert.deepEqual(sent,[saved,saved])
 assert.deepEqual((await w.context()).selection,saved)
 await open()
 assert.equal(await button('Mobile').getAttribute('aria-pressed'),'true')
 assert.equal(await button('Estático').getAttribute('aria-pressed'),'false')
 assert.equal(await button('Inspiración').getAttribute('aria-pressed'),'true')
 const pin=button('Quitar referencia Editorial')
 await pin.waitFor()
 await button('Auto · Ejemplar').waitFor()
 await page.waitForFunction(()=>document.activeElement?.matches('.rq-composer-input'))
 await page.keyboard.press('Shift+Tab')
 assert.ok(await pin.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
})

test('Reintentar una edición conserva destino, instrucciones, adjuntos y referencias hasta la confirmación',async t=>{
 const {w,page,field,button,open}=await panel(t,{selection:{...saved,selectedPrototypeIds:[]}})
 const request=w.request.bind(w)
 const prompts=[]
 w.request=async(path,method,body)=>{
   if(path!=='api/prompt')return request(path,method,body)
   prompts.push(body)
   return prompts.length===1?{error:'Reintenta el envío'}:{data:{dispatched:true}}
 }
 await open()
 await button('Auto').click()
 await button('Ejemplar desktop').click()
 await field.fill('Título breve para móvil')
 const image=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1])
 await page.locator('.rq-dock-bottom input[type=file]').setInputFiles({name:'fondo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')})
 await button('Quitar imagen').waitFor()
 await field.press('Enter')
 await page.locator('.rq-dock-top button').getByText('Reintenta el envío').waitFor()
 await open()
 await button('Editando: Ejemplar').waitFor()
 await button('Quitar referencia Editorial').waitFor()
 await button('Quitar imagen').waitFor()
 assert.equal(await field.inputValue(),'Título breve para móvil')
 const cleared=page.waitForResponse(matches(contextPath))
 await field.press('Enter')
 await cleared
 assert.equal(prompts.length,2)
 assert.deepEqual(prompts[1],prompts[0])
 assert.equal(prompts[0].selectedPrototypeId,'ejemplar')
 assert.equal(prompts[0].intentMode,'edit')
 assert.deepEqual(prompts[0].pinnedReferenceIds,['r1'])
 assert.equal(prompts[0].images.length,1)
 assert.equal(prompts[0].interactive,false)
 assert.equal(prompts[0].viewport,'mobile')
 await open()
 assert.equal(await field.inputValue(),'')
 assert.equal(await button('Quitar imagen').count(),0)
 assert.deepEqual((await w.context()).selection.pinnedReferenceIds,[])
})

test('Una respuesta tardía no borra otro borrador ni sus referencias',async t=>{
 const {w,page,field,button,open}=await panel(t)
 const request=w.request.bind(w)
 const pending=Promise.withResolvers()
 w.request=(path,...rest)=>path==='api/prompt'?pending.promise:request(path,...rest)
 await open()
 await field.fill('Primer pedido')
 let count=0
 page.on('request',r=>{if(r.url().endsWith('/rpc')&&r.postDataJSON().path==='api/prompt')count++})
 const sent=page.waitForRequest(r=>r.url().endsWith('/rpc')&&r.postDataJSON().path==='api/prompt')
 await field.press('Enter')
 await sent
 await page.keyboard.press('Enter')
 await open()
 assert.equal(count,1)
 await field.fill('Segundo pedido')
 await button('Fiel').click()
 assert.equal(await button('Enviar a Codex').isDisabled(),true)
 pending.resolve({data:{dispatched:true}})
 await page.locator('.rq-dock-top button').getByText('Enviado a Codex…').waitFor()
 assert.equal(await field.inputValue(),'Segundo pedido')
 assert.equal(await button('Fiel').getAttribute('aria-pressed'),'true')
 await button('Quitar referencia Editorial').waitFor()
})

test('Una escritura fallida se reintenta después de sincronizar sin cambiar de selección',async t=>{
 const {w,page,sent}=await panel(t,{selection:{...saved,selectedPrototypeIds:[]}})
 const request=w.request.bind(w)
 let fail=true
 w.request=(path,...rest)=>{
   if(path===contextPath&&fail){fail=false;return {error:'Sin conexión'}}
   return request(path,...rest)
 }
 const failed=page.waitForResponse(matches(contextPath))
 await page.keyboard.press('Control+a')
 await failed
 const retry=page.waitForResponse(matches(contextPath))
 await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
 await retry
 assert.deepEqual(sent.slice(1),[saved,saved])
 assert.deepEqual((await w.context()).selection,saved)
})

test('Los cambios durante un envío se agrupan en el último contexto y respetan el orden',async t=>{
 const {w,page,button,open,sent}=await panel(t)
 const pending=Promise.withResolvers()
 let hold=true
 const request=w.request.bind(w)
 w.request=(path,...rest)=>{
   if(path===contextPath&&hold){
     hold=false
     return pending.promise
   }
   return request(path,...rest)
 }
 await open()
 const started=page.waitForRequest(r=>r.url().endsWith('/rpc')&&r.postDataJSON().path===contextPath)
 await button('Desktop').click()
 await started
 await button('Fiel').click()
 await button('Estático').click()
 await button('Mobile').click()
 // Wait past the debounce while the earlier write is still in flight.
 await page.waitForTimeout(250)
 assert.equal(sent.length,2)
 const updated=page.waitForResponse(r=>matches(contextPath)(r)&&r.request().postDataJSON().body.referenceMode==='faithful')
 pending.resolve({error:'Sin conexión'})
 await updated
 const latest={...saved,referenceMode:'faithful',promptInteractive:true}
 assert.deepEqual(sent,[saved,{...saved,promptViewport:'desktop'},latest])
 assert.deepEqual((await w.context()).selection,latest)
})

test('Una respuesta de otra revisión recupera el catálogo completo y el frame desde la última confirmación',async t=>{
 const {page,w,button,open}=await panel(t)
 await open()
 const pin=button('Quitar referencia Editorial')
 await pin.waitFor()
 const revision=await page.evaluate(()=>window.rqRevision)
 assert.ok(revision)
 const request=w.request.bind(w),reads=[]
 w.request=async(path,method,body)=>{
   const response=await request(path,method,body)
   if(path!=='api/changes')return response
   reads.push(body)
   if(reads.length===1){
     return {revision:'descartada',data:{...response.data,referencesFrom:'otro-panel'}}
   }
   return response
 }
 await w.save({id:'ejemplar',html:'<h1>Segunda versión</h1>'})
 const complete=page.waitForResponse(r=>matches('api/changes')(r)&&r.request().postDataJSON().body.catalog==='full')
 await page.evaluate(()=>window.dispatchEvent(new Event('rq:sync')))
 const response=await (await complete).json()
 assert.deepEqual(reads.slice(0,2).map(r=>[r.revision,r.catalog]),[[revision,'reuse'],[revision,'full']])
 assert.equal(response.data.state.references[0].id,'r1')
 assert.deepEqual(response.data.reload,['ejemplar'])
 await page.waitForFunction(value=>window.rqRevision===value,response.revision)
 await page.locator('iframe[data-prototype-id="ejemplar"]').contentFrame()
   .getByRole('heading',{name:'Segunda versión'}).waitFor()
 await pin.waitFor()
})

test('El menú de diagnóstico y el reintento del frame no aceptan una respuesta cancelada',async t=>{
 const {page,w,button}=await panel(t)
 const frame=await w.frame('ejemplar')
 const reviewPath='api/prototypes/'+frame.id+'/visual-review'
 const pending=Promise.withResolvers(),diagnosis=Promise.withResolvers()
 t.after(()=>{pending.resolve({data:{cancelled:true}});diagnosis.resolve({data:{cancelled:true}})})
 const calls=[],request=w.request.bind(w)
 w.request=async(path,method,body)=>{
   if(path.endsWith('/cancel'))return {data:{ok:true,abortedBeforeDispatch:true,prototype:frame}}
   if(path!==reviewPath)return request(path,method,body)
   calls.push([body.mode,body.conversationId])
   if(calls.length===1)return {error:'Prueba de reintento'}
   if(calls.length===2)return pending.promise
   return diagnosis.promise
 }
 await button('Revisar y corregir').click()
 const retry=button('Reintentar revisión')
 await retry.waitFor()
 await retry.press('Enter')
 const stop=button('Detener revisión')
 await stop.click()
 await button('Revisar y corregir').waitFor()
 await button('Acciones del frame').click()
 await page.getByRole('button',{name:/^Revisar.*Tamaño actual/}).click()
 await page.getByRole('button',{name:/Solo diagnosticar/}).click()
 await stop.waitFor()
 const late=page.waitForResponse(matches(reviewPath))
 pending.resolve({data:{dispatched:true,prototype:{...frame,title:'Respuesta caducada'}}})
 await late
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 assert.equal(await stop.count(),1)
 assert.equal(await page.getByText('Respuesta caducada').count(),0)
 diagnosis.resolve({data:{dispatched:true,prototype:frame}})
 await button('Revisar y corregir').waitFor()
 assert.deepEqual(calls,[['fix','codex'],['fix','codex'],['report','codex']])
 assert.equal(await w.html(frame.id),'<h1>Prueba</h1>')
})
