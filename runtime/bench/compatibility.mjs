// Use an executable built from the base commit. No user workspace is opened.
// This deliberately restarts the processes to force a round trip through disk.
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {connectTestServer} from '../test-client.mjs'
import {binary} from '../server-command.mjs'

const arg = process.argv.indexOf('--binary')
assert.ok(arg > 0 && process.argv[arg+1], 'Indica --binary con la ruta del ejecutable de partida')
const previous = resolve(process.argv[arg+1])
assert.notEqual(previous,binary,'El control debe ser un ejecutable independiente')
const imageDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

async function withServer(root, mode, run) {
  const cleanup=[]
  try {
    const old=mode==='previous'
    const {call}=await connectTestServer({after:fn=>cleanup.push(fn)},old?'aot':mode,root,old?previous:undefined)
    async function ui(path,method='GET',body={}) {
      const response=await call('riquex_ui',{path,method,body})
      assert.equal(response.error,undefined,path)
      return response
    }
    return await run(call,ui)
  } finally {
    for (const close of cleanup) await close()
  }
}

for (const mode of ['node','aot']) {
  const root=await mkdtemp(join(tmpdir(),'rq-roundtrip-'))
  const original='<main>Original</main>', revised='<main>Revisado</main>'
  const {id,reference,revision,baseVersion}=await withServer(root,'previous',async(call,ui)=>{
    await ui('api/settings','PATCH',{reviewMode:'off',accentHue:61})
    const {id}=await call('riquex_frame',{title:'Tienda',html:original,requirements:{responsive:true}})
    const data=await call('riquex_context',{id})
    const upload=await ui('api/references/upload','POST',{title:'Referencia',imageDataUrl})
    const reference=upload.data.reference.id
    await ui('api/ui-context','POST',{conversationId:'codex',selectedPrototypeIds:[id],pinnedReferenceIds:[reference]})
    await ui('api/comments','POST',{anchorType:'artboard',prototypeId:id,x:15,y:18,body:'Pendiente'})
    const {revision}=await ui('api/changes','GET',{initial:true})
    return {id,reference,revision,baseVersion:data.baseVersion}
  })
  async function check(ui) {
    const {data:{state,selection}}=await ui('api/changes','GET',{initial:true})
    assert.equal(state.settings.reviewMode,'off')
    assert.equal(state.settings.accentHue,61)
    assert.deepEqual(state.prototypes.map(p=>p.id),[id])
    assert.equal(state.prototypes[0].requirements.responsive,true)
    assert.equal(state.comments[0].body,'Pendiente')
    assert.equal(state.comments[0].prototypeId,id)
    assert.equal(state.references[0].id,reference)
    assert.deepEqual(selection.pinnedReferenceIds,[reference])
    assert.deepEqual(selection.selectedPrototypeIds,[id])
  }
  const version=await withServer(root,mode,async(call,ui)=>{
    const {data}=await ui('api/changes','GET',{revision,catalog:'reuse'})
    assert.equal(data.referencesFrom,undefined)
    assert.equal(data.state.references[0].id,reference)
    await check(ui)
    assert.equal((await call('riquex_context',{id})).baseVersion,baseVersion)
    await call('riquex_frame',{id,baseVersion,patches:[{before:'Original',after:'Revisado'}]})
    const edited=await call('riquex_context',{id})
    assert.equal(edited.html,revised)
    assert.notEqual(edited.baseVersion,baseVersion)
    const conflict=await ui('api/prototypes/'+id+'/html','POST',{originalHtml:original,html:'Obsoleto'})
    assert.equal(conflict.data.conflict,true)
    return edited.baseVersion
  })
  await withServer(root,'previous',async(call,ui)=>{
    await check(ui)
    const edited=await call('riquex_context',{id})
    assert.equal(edited.html,revised)
    assert.equal(edited.baseVersion,version)
  })
  console.log('OK anterior → '+mode+' → anterior')
}
