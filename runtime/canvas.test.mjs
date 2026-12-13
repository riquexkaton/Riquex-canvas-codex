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
 assert.equal((await t.state()).settings.jelly,20)
 for(const jelly of [0,85,100]){
   await t.request('api/settings','PATCH',{jelly})
   assert.equal((await t.state()).settings.jelly,jelly)
 }
 await assert.rejects(t.request('api/settings','PATCH',{jelly:101}))
})
