import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'riquex-test-'))
const {workspace}=await import('./core.mjs')
const w=await workspace('A')
const html='<!doctype html><html><head></head><body><h1>Contenido</h1></body></html>'
test('Reserva, edición, actualización, selección y aislamiento',async()=>{
 const r=await w.request('api/prompt','POST',{intentMode:'create',prompt:'Tienda',viewport:'mobile'})
 const {id}=r.data.prototype
 assert.match(r.message,/tienda/)
 const old=await w.changes('')
 await w.save({id,html})
 assert.deepEqual((await w.changes(old.revision)).data.reload,[id])
 await w.request('api/ui-context','POST',{conversationId:'codex',selectedPrototypeIds:[id]})
 assert.deepEqual((await w.context()).selection.selectedPrototypeIds,[id])
 assert.equal((await w.context(id)).html,html)
 assert.equal((await w.frame(id)).generationStatus,'ready')
 assert.equal((await (await workspace('B')).state()).prototypes.length,0)
 assert.match((await w.request('preview/'+id,'GET',{freeze:true})).raw,/inspector-bridge/)
 const patch=await w.request('api/prototypes/'+id,'PATCH',{x:420,title:'Nueva'})
 assert.equal(patch.data.x,420)
 assert.equal(patch.data.viewport,'mobile')
 assert.equal(patch.data.title,'Nueva')
 const duplicate=(await w.request('api/prototypes/'+id+'/duplicate','POST')).data
 assert.equal(await w.html(duplicate.id),html)
 await w.request('api/prototypes/'+duplicate.id,'DELETE')
 assert.equal((await w.state()).prototypes.length,1)
})
test('Comentarios, resolución y exportación',async()=>{
 const p=await w.save({title:'Editorial',html})
 const note=await w.request('api/comments','POST',{body:'Cambiar',prototypeId:p.id,x:10,y:24,anchorType:'artboard',autoDispatch:true})
 assert.match(note.message,/Cambiar/)
 await w.save({id:p.id,html,commentIds:[note.data.comment.id]})
 assert.equal((await w.s.getComment(note.data.comment.id)).status,'resolved')
 const {fileName,folderName}= (await w.request('api/prototypes/'+p.id+'/export','POST')).data
 const out=await readFile(join(folderName,fileName),'utf8')
 assert.ok(out.includes('Contenido')&&!out.includes('__RQ_PROTOTYPE_ID__')&&!out.includes('../../kit/'))
})
test('Referencias, captura de frame y revisión DOM',async()=>{
 const p=await w.save({title:'Captura',html})
 const ref=(await w.request('api/references/from-prototype/'+p.id,'POST',{title:p.title})).data.reference
 assert.ok((await w.request('api/references/'+ref.id+'/image')).raw.startsWith('data:image/'))
 const report=await w.request('api/prototypes/'+p.id+'/visual-review','POST',{mode:'report'})
 assert.ok(report.data.dispatched)
 const {id,ticket}=JSON.parse(report.message.split('\n')[1])
 assert.equal(report.data.prototype.generationKind,'scan')
 assert.equal((await w.frame(id)).generationLabel,'Revisando…')
 await assert.rejects(review(w,{id,ticket,action:'patch',patches:[{before:'Contenido',after:'Otro'}]}),/solo lectura/)
 await review(w,{id,ticket,action:'finish'})
 assert.equal((await w.frame(id)).generationStatus,'ready')
 assert.equal(await w.html(id),html)
 await w.request('api/references/'+ref.id,'DELETE')
})

test.after(async()=>{await (await import('../packages/server/dist/urlExtractor.js')).closeCaptureBrowser()})

test('Loader visible al sincronizar, edición y cancelación',async()=>{
 const t=await workspace('loader')
 const {id}=await t.begin({action:'create',title:'Nuevo'})
 const first=await t.changes('')
 assert.equal(first.data.focus,id)
 assert.equal(first.data.state.prototypes[0].generationStatus,'generating')
 await t.begin({action:'cancel',id})
 assert.equal((await t.state()).prototypes.length,0)
 const p=await t.save({title:'Original',html})
 const res=await t.request('api/prompt','POST',{intentMode:'edit',selectedPrototypeId:p.id,prompt:'Editar'})
 assert.equal(res.data.prototype.generationKind,'edit')
 await t.request(res.rollback,'POST')
 assert.equal(await t.html(p.id),html)
 assert.equal((await t.frame(p.id)).generationStatus,'ready')
})

test('Dos paneles reciben la misma recarga y el foco aunque uno quede en segundo plano',async()=>{
 const t=await workspace('two-panels')
 assert.equal((await t.context()).panelRecentlyActive,false)
 const {id}=await t.begin({action:'create',title:'Brisa'})
 const a=await t.request('api/changes','GET',{displayMode:'fullscreen'}),b=await t.changes('')
 assert.equal((await t.context()).panelRecentlyActive,true)
 await t.save({id,html})
 const first=await t.changes(a.revision)
 assert.deepEqual(first.data.reload,[id])
 assert.deepEqual((await t.changes(first.revision)).data,{})
 const second=await t.changes(b.revision)
 assert.deepEqual(second.data.reload,[id])
 assert.equal(second.data.focus,id)
 await t.begin({action:'edit',id})
 const editing=await t.changes(first.revision)
 await t.save({id,html:html.replace('Contenido','Cambio')})
 for(const panel of [editing,second,{revision:'expired'}]){
   assert.deepEqual((await t.changes(panel.revision)).data.reload,[id])
 }
})

test('Cancelar edición no exige recargar el mismo HTML',async()=>{
 const t=await workspace('cancel-edit')
 const {id}=await t.save({title:'Brisa',html})
 const initial=await t.changes('')
 await t.begin({action:'edit',id})
 const edit=await t.changes(initial.revision)
 assert.deepEqual(edit.data.reload,[])
 await t.begin({action:'cancel',id})
 const end=await t.changes(edit.revision)
 assert.deepEqual(end.data.reload,[])
 assert.equal(end.data.state.prototypes[0].generationStatus,'ready')
})

test('Una miniatura no cuenta como panel y tampoco invalida el panel activo',async()=>{
 const t=await workspace('inline-only')
 for(const displayMode of ['inline','pip',undefined,'unknown']){
   await t.request('api/changes','GET',{displayMode})
   assert.equal((await t.context()).panelRecentlyActive,false)
 }
 await t.request('api/changes','GET',{displayMode:'fullscreen'})
 await t.request('api/changes','GET',{displayMode:'inline'})
 assert.equal((await t.context()).panelRecentlyActive,true)
 t.panelSeenAt=Date.now()-15000
 await t.request('api/changes','GET',{displayMode:'inline'})
 assert.equal((await t.context()).panelRecentlyActive,false)
})

test('Gelatina configurable por conversación',async()=>{
 const t=await workspace('jelly')
 assert.equal((await t.state()).settings.jelly,0)
 await t.request('api/settings','PATCH',{developerMode:true,showPins:false})
 for(const jelly of [0,85,100]){
   await t.request('api/settings','PATCH',{jelly})
   await t.request('api/settings','PATCH',{accentHue:120})
   const settings=await t.s.readSettings()
   assert.equal(settings.jelly,jelly)
   assert.equal(settings.developerMode,true)
   assert.equal(settings.showPins,false)
 }
 await assert.rejects(t.request('api/settings','PATCH',{jelly:101}))
})

import {submit,review} from './review.mjs'
const details=r=>JSON.parse(r.content[0].text)
test('Neko conserva el nivel por conversación y respeta el interruptor de visibilidad',async()=>{
 const t=await workspace('neko-settings')
 const settings=async patch=>(await t.request('api/settings','PATCH',patch)).data
 assert.equal((await t.state()).settings.nekoLevel,'balanced')
 for(const nekoLevel of ['expressive','silent','balanced']){
   await settings({nekoLevel})
   assert.equal((await settings({showNeko:false})).nekoLevel,nekoLevel)
   assert.equal((await settings({showNeko:true})).nekoLevel,nekoLevel)
 }
 await assert.rejects(settings({nekoLevel:'other'}))
})
test('El panel recibe las fases y solo el hallazgo final sin texto de la página',async()=>{
 const t=await workspace('neko-review')
 const {id}=await t.save({html})
 const feedback=async()=> (await t.request('api/state')).data.prototypes[0].review
 const start=async()=>JSON.parse((await t.request('api/prototypes/'+id+'/visual-review','POST',{mode:'fix'})).message.split('\n')[1])
 const item={category:'contrast',message:'Texto de prueba',selector:'#example',viewport:'Mobile 390×820'}
 t.inspectDraft=async()=>({findings:[{category:'console',severity:'error',message:'Error'},item],screenshots:[{path:import.meta.filename}]})
 const first=await start()
 assert.equal((await feedback()).phase,'analysis')
 await review(t,{id,ticket:first.ticket,action:'finish'})
 const result=await feedback()
 assert.equal(result.phase,'finished')
 assert.deepEqual(result.finding,{category:'contrast',viewport:'390×820'})
 assert.equal((await t.context()).prototypes[0].review,undefined)
 const next=await start()
 const phases=[]
 t.inspectDraft=async()=>{
   phases.push((await feedback()).phase)
   return {findings:[],screenshots:[{path:import.meta.filename}]}
 }
 const fixed=details(await review(t,{id,ticket:next.ticket,action:'patch',patches:[{before:'Contenido',after:'Nuevo'}]}))
 await review(t,{id,ticket:fixed.ticket,action:'finish'})
 assert.equal((await feedback()).pass,2)
 assert.equal((await feedback()).finding,undefined)
 await submit(t,{id,html})
 assert.deepEqual(phases,['adjustment','capture'])
 await t.begin({action:'cancel',id})
 assert.equal(await feedback(),undefined)
 t.inspectDraft=async()=>{throw Error('capture failed')}
 const failure=details(await submit(t,{id,html}))
 await review(t,{id,ticket:failure.ticket,action:'finish'})
 assert.equal((await feedback()).incomplete,true)
})
test('La revisión manual continúa al enviar la captura, durante el parche y hasta finish o cancelación',async()=>{
 const t=await workspace('manual')
 const {id}=await t.save({html})
 t.inspectDraft=async()=>({findings:[],screenshots:[]})
 const start=()=>t.request('api/prototypes/'+id+'/visual-review','POST',{mode:'fix'})
 const first=await start()
 const {ticket}=JSON.parse(first.message.split('\n')[1])
 const patch=details(await review(t,{id,ticket,action:'patch',patches:[{before:'Contenido',after:'Revisado'}]}))
 assert.equal((await t.frame(id)).generationLabel,'Revisando…')
 await review(t,{id,ticket:patch.ticket,action:'finish'})
 assert.match(await t.html(id),/Revisado/)
 const second=await start()
 await t.request(second.rollback,'POST')
 assert.equal((await t.frame(id)).generationStatus,'ready')
 await assert.rejects(review(t,{id,ticket:JSON.parse(second.message.split('\n')[1]).ticket,action:'finish'}))
})
test('La vista del lienzo sigue el borrador durante la revisión sin publicarlo',async()=>{
 const t=await workspace('draft-preview')
 const {id}=await t.begin({action:'create',title:'Prueba'})
 const preview=async()=> (await t.request('preview/'+id,'GET',{freeze:true,artboard:true})).raw
 const reserved=await t.changes('')
 assert.match(await preview(),/data-rq-loader="true"/)
 await assert.rejects(t.request('api/prototypes/'+id+'/visual-review','POST'),/listo/)
 const inspected=[]
 t.inspectDraft=async()=>{
   inspected.push(await preview())
   return {findings:[],screenshots:[]}
 }
 const first=details(await submit(t,{id,html}))
 assert.match(inspected[0],/<h1>Contenido<\/h1>/)
 assert.doesNotMatch(inspected[0],/data-rq-loader="true"/)
 const reviewing=await t.changes(reserved.revision)
 assert.deepEqual(reviewing.data.reload,[id])
 assert.match(await preview(),/<h1>Contenido<\/h1>/)
 assert.match((await t.request('preview/'+id)).raw,/data-rq-loader="true"/)
 assert.match(await t.html(id),/data-rq-loader="true"/)
 const fixed=details(await review(t,{id,ticket:first.ticket,action:'patch',patches:[{before:'Contenido',after:'Corregido'}]}))
 assert.match(inspected[1],/<h1>Corregido<\/h1>/)
 assert.deepEqual((await t.changes(reviewing.revision)).data.reload,[id])
 assert.match(await preview(),/<h1>Corregido<\/h1>/)
 await review(t,{id,ticket:fixed.ticket,action:'finish'})
 assert.match(await t.html(id),/Corregido/)
 await submit(t,{id,html})
 const editing=await t.changes('')
 assert.match(await preview(),/<h1>Contenido<\/h1>/)
 await t.begin({action:'cancel',id})
 assert.deepEqual((await t.changes(editing.revision)).data.reload,[id])
 assert.match(await preview(),/<h1>Corregido<\/h1>/)
})
test('Revisión real, parche local y publicación con ticket vigente',async()=>{
 const t=await workspace('audit')
 const r=await submit(t,{html:html.replace('Contenido','Contenido<script>throw Error("fallo de prueba")</script>')})
 const {id,ticket,findings}=details(r)
 assert.equal((await t.frame(id)).generationLabel,'Revisando…')
 assert.equal(r.content.length,2,JSON.stringify(details(r)))
 assert.equal(Buffer.from(r.content[1].data,'base64').toString('ascii',8,12),'WEBP')
 assert.ok(findings.some(f=>f[1]==='console'))
 const fixed=await review(t,{id,ticket,action:'patch',patches:[{before:'<script>throw Error("fallo de prueba")</script>',after:''}],region:'h1'})
 assert.equal(fixed.content.length,2)
 assert.equal(details(fixed).remaining,0)
 await assert.rejects(review(t,{id,ticket,action:'finish'}))
 await review(t,{id,ticket:details(fixed).ticket,action:'finish'})
 assert.equal(await t.html(id),html)
 assert.equal((await t.frame(id)).generationStatus,'ready')
})
test('Preferencias, límites, cancelación y captura fallida',async()=>{
 const t=await workspace('limits')
 const mode=reviewMode=>t.request('api/settings','PATCH',{reviewMode})
 await mode('off')
 const {id}=details(await submit(t,{html}))
 assert.equal((await t.frame(id)).generationStatus,'ready')
 await mode('economy')
 await t.request('api/settings','PATCH',{showPins:false})
 assert.equal((await t.context()).reviewMode,'economy')
 const r=await submit(t,{id,html:html.replace('Contenido','Cambio')})
 assert.equal(details(r).remaining,0)
 assert.equal(await t.html(id),html)
 await t.begin({action:'cancel',id})
 await assert.rejects(review(t,{...details(r),action:'finish'}))
 await mode('full')
 const full=await submit(t,{id,html:html.replace('Contenido','Otro')})
 assert.equal(full.content.length,3)
 await t.begin({action:'cancel',id})
 t.inspectDraft=async()=>{throw Error('captura')}
 const fail=await submit(t,{id,html:html.replace('Contenido','Cambio')})
 assert.ok(details(fail).failure)
 await t.begin({action:'cancel',id})
 assert.equal(await t.html(id),html)
})
