import {connectTestServer,modes} from './test-client.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
for(const mode of modes)test(mode+' · Restauración de pestañas y edición local aislada',async t=>{
 const {c,call}=await connectTestServer(t,mode)
 const old=await c.readResource({uri:'ui://riquex/canvas-123456789abcdef0.html'})
 assert.ok(old.contents[0].text.includes('rq-end'))
 const info=await call('riquex_recovery')
 assert.equal(info.runtime,mode==='aot'?'bun-aot':'node')
 assert.equal(info.buildChanged,false)
 const {id}=await call('riquex_frame',{title:'Test',html:'<p>Demo</p>'})
 const {url}=await call('riquex_recovery',{local:true})
 const {origin,hash}=new URL(url)
 assert.equal((await fetch(origin+'/rpc',{method:'POST'})).status,403)
 const r=await fetch(origin+'/rpc',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+hash.slice(1)},body:JSON.stringify({path:'api/prototypes/'+id,method:'PATCH',body:{title:'Nuevo'}})})
 assert.equal((await r.json()).data.title,'Nuevo')
 assert.equal((await call('riquex_context',{})).prototypes[0].title,'Nuevo')
})
