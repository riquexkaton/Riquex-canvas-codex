import test from 'node:test'
import assert from 'node:assert/strict'
import {connectTestServer,modes} from './test-client.mjs'

for(const mode of modes)test(mode+' · MCP y recuperación local usan el mismo contrato por conversación',async t=>{
  const {call}=await connectTestServer(t,mode)
  const mcp=(path,method='GET',body={},thread='a')=>call('riquex_ui',{path,method,body},thread)
  const {url}=await call('riquex_recovery',{local:true},'a')
  const {origin,hash}=new URL(url)
  const local=async(path,method='GET',body={})=>{
    const res=await fetch(origin+'/rpc',{method:'POST',headers:{
      Origin:origin,Authorization:'Bearer '+hash.slice(1)
    },body:JSON.stringify({path,method,body})})
    assert.equal(res.status,200)
    return res.json()
  }
  async function same(path,method,body){
    const [a,b]=await Promise.all([local(path,method,body),mcp(path,method,body)])
    assert.deepEqual(a,b,path)
    return a
  }
  const empty=await same('api/state')
  assert.deepEqual(empty.data.prototypes,[])
  await local('api/settings','PATCH',{accentHue:43,reviewMode:'off'})
  assert.equal((await same('api/settings')).data.reviewMode,'off')
  const other=await mcp('api/settings','GET',{},'b')
  assert.equal(other.data.accentHue,43)
  assert.equal(other.data.reviewMode,'balanced')
  const html='<main>Diseño del hilo A</main>'
  const {id}=await call('riquex_frame',{title:'Documento',html},'a')
  const path='api/prototypes/'+id
  assert.equal((await same(path+'/html')).raw,html)
  assert.match((await same('preview/'+id)).raw,/Diseño del hilo A/)
  assert.equal((await mcp('api/state','GET',{},'b')).data.prototypes.length,0)
  assert.ok((await mcp(path+'/html','GET',{},'b')).error)
  const {revision}=await same('api/changes','GET',{initial:true})
  assert.ok(revision)
  assert.deepEqual((await same('api/changes','GET',{revision})).data,{})
  assert.deepEqual((await same(path+'/html','POST',{html:'Tres',originalHtml:'Base antigua'})).data,{conflict:true})
  assert.deepEqual((await local(path+'/html','POST',{html:'Dos',originalHtml:html})).data,{saved:true})
  const delta=await same('api/changes','GET',{revision})
  assert.deepEqual(delta.data.reload,[id])
  assert.equal((await same(path+'/html')).raw,'Dos')
  assert.match((await same('api/settings','PATCH',{_resetId:'obsoleto',accentHue:90})).error,/restablecido/)
  assert.equal((await same('api/settings')).data.accentHue,43)
  const upload=await mcp('api/references/upload','POST',{title:'Estudio',imageDataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='})
  const reference=upload.data.reference
  const initial=await same('api/changes','GET',{initial:true,catalog:'reuse'})
  assert.equal(initial.data.state.references[0].id,reference.id)
  await local(path+'/html','POST',{html:'Tres',originalHtml:'Dos'})
  const reader={revision:initial.revision,catalog:'reuse'}
  const update=await same('api/changes','GET',reader)
  assert.equal(update.data.referencesFrom,reader.revision)
  assert.ok(!('references' in update.data.state))
  assert.deepEqual(update.data.reload,[id])
  for(const params of [{revision:reader.revision},{...reader,revision:'expired'},{...reader,initial:true},{revision:update.revision,catalog:'full'}]){
    const full=await same('api/changes','GET',params)
    assert.deepEqual(full.data.state.references,initial.data.state.references)
    assert.equal(full.data.referencesFrom,undefined)
  }
  await mcp('api/references/'+reference.id,'DELETE',{},'b')
  const deleted=await same('api/changes','GET',{...reader,revision:update.revision})
  assert.deepEqual(deleted.data.state.references,[])
  assert.equal(deleted.data.referencesFrom,undefined)
  assert.match((await same('api/desconocida')).error,/Operación/)

  // Use the state read as a barrier on the MCP stream. Recovery must be
  // able to cancel a scan that was started from the other transport.
  const scan=mcp(path+'/visual-review','POST',{mode:'report'})
  assert.equal((await mcp(path+'/html')).raw,'Tres')
  assert.equal((await local(path+'/cancel','POST')).data.ok,true)
  assert.match((await scan).error,/cancelada|reemplazada/)
  const final=await same('api/state')
  assert.equal(final.data.prototypes[0].generationStatus,'ready')
  assert.equal((await same(path+'/html')).raw,'Tres')
})
