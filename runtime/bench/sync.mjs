// Synthetic cross-process synchronization. Reuses only temporary data.
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {connectTestServer} from '../test-client.mjs'

const root=await mkdtemp(join(tmpdir(),'rq-sync-'))
process.env.RIQUEX_CODEX_DATA=root
const {workspace}=await import('../core.mjs')
const w=await workspace('demo')
const cleanup=[]
const mode=process.argv.includes('--aot')?'aot':'node'
const imageDataUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const bytes=result=>Buffer.byteLength(JSON.stringify(result))
const round=n=>Math.round(n*100)/100
const idle=async read=>{
  const times=[]
  for(let i=0;i<23;i++){
    const start=performance.now()
    const response=await read()
    if(i>=3)times.push(performance.now()-start)
    assert.deepEqual(response.data,{})
  }
  times.sort((a,b)=>a-b)
  return {medianMs:round((times[9]+times[10])/2),p95Ms:round(times[18])}
}

try{
  const {call}=await connectTestServer({after:fn=>cleanup.push(fn)},mode,root)
  let frames=0,refs=0,last
  const remote=body=>call('riquex_ui',{path:'api/changes',method:'GET',body})
  for(const [size,catalog] of [[1,0],[20,0],[50,0],[100,0],[100,100]]){
    while(frames<size){
      last=await w.save({html:'<main>Estudio '+frames+'</main>',title:'Estudio '+frames})
      frames++
    }
    while(refs<catalog){
      await w.request('api/references/upload','POST',{title:'Referencia '+refs++,imageDataUrl})
    }
    const a=await w.run(()=>w.changes(undefined,true))
    const b=await remote({initial:true})
    assert.equal(b.data.state.references.length,catalog)
    const local=await idle(()=>w.run(()=>w.changes(a.revision)))
    const mcp=await idle(()=>remote({revision:b.revision}))
    await w.save({id:last.id,html:'<main>Edición externa '+size+'/'+catalog+'</main>'})
    const start=performance.now()
    const changed=await remote({revision:b.revision})
    const changeMs=round(performance.now()-start)
    assert.deepEqual(changed.data.reload,[last.id])
    assert.equal(changed.data.state.prototypes.length,size)
    const reuse=await remote({revision:b.revision,catalog:'reuse'})
    const restored={...reuse.data.state,references:reuse.data.state.references??b.data.state.references}
    assert.deepEqual(restored,changed.data.state)
    assert.deepEqual(reuse.data.reload,changed.data.reload)
    console.log(JSON.stringify({mode,size,catalog,local,mcp,changeMs,bytes:bytes(changed),compactBytes:bytes(reuse),reload:changed.data.reload.length}))
  }
}finally{
  for(const fn of cleanup)await fn()
}
