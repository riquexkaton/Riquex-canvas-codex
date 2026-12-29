import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {review,submit,reviewPreview} from './review.mjs'
import {decidePublication,needsBaseline} from './review/decision.mjs'
import {dispatchPanel} from './transport/panel.mjs'

const root=await mkdtemp(join(tmpdir(),'rq-concurrency-'))
process.env.RIQUEX_CODEX_DATA=root
const {workspace}=await import('./core.mjs')
const read=r=>JSON.parse(r.content[0].text)
const severe={category:'overflow',severity:'error',selector:'body',message:'Exceso',code:'layout.overflow'}
const report=(findings=[])=>({screenshots:[{path:import.meta.filename,label:'800×600',region:'#a'}],
  testedViewports:['800×600'],findings,incomplete:false})
const req=(w,id,op,body)=>dispatchPanel(w,'api/prototypes/'+id+'/'+op,'POST',body)
const draft=(w,id,html='Propuesta')=>submit(w,{id,html}).then(read)
const action=(w,{id,ticket},name,rest={})=>review(w,{id,ticket,action:name,...rest}).then(read)

// Keep one Chromium call open until the competing operation has completed.
// No sleeps or second UI actions are used to simulate a race.
function hold(w){
  const entered=Promise.withResolvers(),release=Promise.withResolvers()
  w.inspectDraft=async()=>{entered.resolve();return release.promise}
  return {entered:entered.promise,release:release.resolve}
}
async function concurrently(w,start,compete){
  const gate=hold(w)
  const result=start()
  const rejected=assert.rejects(result,/cancelada|reemplazada|inexistente|restablecido/)
  const timer=setTimeout(()=>gate.release(report()),3000)
  try{
    await Promise.race([gate.entered,result])
    await compete()
  }finally{
    clearTimeout(timer)
    gate.release(report())
  }
  await rejected
}

test('una recuperación no se contabiliza como autocorrección y respeta los modos de lectura',()=>{
  const d=Object.freeze({pass:2,findings:[severe],verification:{verified:1}})
  assert.ok(needsBaseline(d))
  assert.equal(decidePublication(d).quality,'incomplete')
  const result=decidePublication(d,{findings:[],incomplete:false})
  assert.equal(result.source,'original')
  assert.equal(result.quality,'restored')
  assert.equal(result.corrections.resolved,undefined)
  assert.equal(decidePublication(d,{findings:[severe]}).quality,'pending')
  assert.equal(decidePublication({...d,manual:'report'}).keepOriginal,true)
  assert.equal(decidePublication({...d,created:true}).quality,'pending')
  const clean={...d,firstFindings:new Set(['original']),clean:{pass:1}}
  assert.ok(!needsBaseline(clean))
  assert.equal(decidePublication(clean).source,'clean')
  assert.equal(decidePublication(clean).corrections.resolved,1)
  assert.equal(decidePublication({...d,initial:[],guard:{pass:1,findings:[severe]}}).source,'original')
})

test('dos lectores y un cambio de formato progresan durante una revisión manual',async()=>{
  const w=await workspace('manual-race')
  const {id}=await w.save({html:'Uno'})
  await concurrently(w,()=>req(w,id,'visual-review',{mode:'fix'}),async()=>{
    const [a,b]=await Promise.all([1,2].map(()=>dispatchPanel(w,'api/changes','GET',{})))
    assert.equal(a.data.state.prototypes[0].id,id)
    assert.equal(b.data.state.prototypes[0].id,id)
    await assert.rejects(req(w,id,'visual-review',{}),/listo/)
    assert.deepEqual((await req(w,id,'html',{html:'Dos',originalHtml:'Uno'})).data,{saved:true})
    assert.deepEqual((await req(w,id,'html',{html:'Tres',originalHtml:'Uno'})).data,{conflict:true})
  })
  assert.equal(await w.html(id),'Dos')
  assert.equal((await w.frame(id)).generationStatus,'ready')
  assert.equal(reviewPreview(w,id,true),undefined)
})

for(const name of ['inspect','finish'])test('cancelar durante '+name+' invalida el pase y permite editar',async()=>{
  const w=await workspace('cancel-'+name)
  const {id}=await w.save({html:'Publicado'})
  w.inspectDraft=async()=>report([severe])
  const first=await draft(w,id)
  await concurrently(w,()=>action(w,first,name,{region:'#a'}),async()=>{
    await assert.rejects(action(w,first,'finish'),/ocupada/)
    await w.run(()=>w.begin({action:'cancel',id}))
    assert.deepEqual((await req(w,id,'html',{html:'Posterior',originalHtml:'Publicado'})).data,{saved:true})
  })
  assert.equal(await w.html(id),'Posterior')
  await assert.rejects(action(w,first,'finish'),/inexistente/)
})

test('un fallo de inspección libera el ticket y conserva el presupuesto',async()=>{
  const w=await workspace('failed-inspection')
  const {id}=await w.save({html:'Guardado'})
  w.inspectDraft=async()=>report()
  const first=await draft(w,id)
  w.inspectDraft=async()=>{throw Error('Captura fallida')}
  await assert.rejects(action(w,first,'inspect',{region:'#a'}),/Captura fallida/)
  w.inspectDraft=async()=>report()
  assert.equal((await action(w,first,'inspect',{region:'#a'})).remaining,first.remaining-1)
  const second=await action(w,first,'patch',{patches:[{before:'Propuesta',after:'Publicable'}]})
  await assert.rejects(action(w,first,'finish'),/caducada/)
  assert.equal((await action(w,second,'finish')).quality,'checked')
  assert.equal(await w.html(id),'Publicable')
})

test('un reinicio externo durante la captura impide confirmar el resultado anterior',async()=>{
  const w=await workspace('reset-id')
  const {id}=await w.save({html:'Guardado'})
  w.inspectDraft=async()=>report()
  const first=await draft(w,id)
  await concurrently(w,()=>action(w,first,'inspect',{region:'#a'}),async()=>{
    // A second process updates the reset marker while this process is inspecting.
    await writeFile(join(root,'reset-id'),'nuevo')
    await w.run(()=>w.save({id,html:'Después del reinicio'}))
  })
  assert.equal(await w.html(id),'Después del reinicio')
  assert.equal(w.resetId,'nuevo')
  assert.equal(reviewPreview(w,id,true),undefined)
})

test('un cambio externo del HTML durante una miniatura conserva la versión nueva',async()=>{
  const {thumbnailFor}=await import('./preview/thumbnails.mjs')
  const w=await workspace('external-thumbnail')
  const {id,updatedAt}=await w.save({html:'<main>Uno</main>'})
  const late=await thumbnailFor(w,id,false,async()=>{
    await writeFile(w.s.prototypeHtmlPath(id),'<main>Dos</main>')
    return {raw:'Uno'}
  })
  assert.deepEqual(late,{raw:null})
  assert.equal((await w.frame(id)).updatedAt,updatedAt)
  assert.equal(await w.html(id),'<main>Dos</main>')
  const capture=async()=>({raw:'Dos'})
  assert.equal((await thumbnailFor(w,id,false,capture)).raw,'Dos')
  await w.s.updatePrototype(id,{title:'Renombrado'})
  assert.equal((await thumbnailFor(w,id,false,()=>assert.fail('recaptura por título'))).raw,'Dos')
})

test('cancelar inmediatamente después de pedir una revisión manual evita abrirla más tarde',async()=>{
  const w=await workspace('cancel-before-read')
  const {id}=await w.save({html:'Texto publicado'})
  const gate=hold(w)
  const result=req(w,id,'visual-review',{mode:'report',_resetId:w.resetId})
  const rejected=assert.rejects(result,/cancelada|reemplazada/)
  try{
    await req(w,id,'cancel',{})
  }finally{
    gate.release(report())
  }
  await rejected
  assert.equal((await w.frame(id)).generationStatus,'ready')
  assert.equal(await w.html(id),'Texto publicado')
  assert.equal(reviewPreview(w,id,true),undefined)
})
