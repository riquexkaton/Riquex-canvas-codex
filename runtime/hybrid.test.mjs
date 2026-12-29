import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {binary,serverCommand} from './server-command.mjs'
import {connectTestServer,modes} from './test-client.mjs'

test('Selección de servidor sin depender del directorio de trabajo',()=>{
  const node=serverCommand('node')
  assert.equal(node.command,process.execPath)
  assert.equal(node.args.length,1)
  assert.deepEqual(serverCommand('auto',binary+'.missing'),node)
  assert.throws(()=>serverCommand('aot',binary+'.missing'),{code:'ENOENT'})
  assert.throws(()=>serverCommand('otro'))
  if(modes.includes('aot')){
    assert.deepEqual(serverCommand(),{command:binary,args:[],env:{RIQUEX_NODE:process.execPath}})
  }
})

if(modes.includes('aot'))test('Cambiar de Node a AOT y volver conserva el frame y su versión',async t=>{
  const root=await mkdtemp(join(tmpdir(),'rq-switch-'))
  const node=await connectTestServer(t,'node',root)
  await node.call('riquex_ui',{path:'api/settings',method:'PATCH',body:{reviewMode:'off'}})
  const {id}=await node.call('riquex_begin',{action:'create',title:'Cambio de motor'})
  await node.call('riquex_frame',{id,html:'<h1>Uno</h1>'})
  const {baseVersion}=await node.call('riquex_context',{id})
  await node.c.close()

  const aot=await connectTestServer(t,'aot',root)
  assert.equal((await aot.call('riquex_context',{id})).baseVersion,baseVersion)
  await aot.call('riquex_begin',{action:'edit',id})
  const saved=await aot.call('riquex_frame',{id,baseVersion,patches:[{before:'Uno',after:'Dos'}]})
  assert.equal(saved.quality,'off')
  await aot.c.close()

  const fallback=await connectTestServer(t,'node',root)
  const edited=await fallback.call('riquex_context',{id})
  assert.equal(edited.html,'<h1>Dos</h1>')
  assert.notEqual(edited.baseVersion,baseVersion)
})

for(const mode of modes)test(mode+' · El panel empaquetado coincide y Vite entrega cambios por IPC',{timeout:40000},async t=>{
  const {c,call}=await connectTestServer(t,mode)
  const {uri}=await call('riquex_recovery')
  const {contents}=await c.readResource({uri})
  const page=await readFile(new URL('./canvas.html',import.meta.url),'utf8')
  assert.ok(contents[0].text===page,'El servidor devolvió otra compilación del panel')
  const plugin=new URL('../market/plugins/riquex-canvas/',import.meta.url)
  const manifest=JSON.parse(await readFile(new URL('.codex-plugin/plugin.json',plugin),'utf8'))
  const logo=await readFile(new URL(manifest.interface.logo,plugin),'base64')
  assert.ok(page.includes('<link rel="icon" href="data:image/svg+xml;base64,'+logo+'">'),'El panel debe usar el logotipo del complemento')
  const update=async body=>{
    const r=await call('riquex_ui',{path:'api/dev-update',method:'GET',body})
    assert.ifError(r.error)
    return r
  }
  let bundle=await update({})
  while(bundle.building && !t.signal.aborted){
    await wait(300)
    bundle=await update({})
  }
  const {jsId,cssId,js,css}=bundle
  assert.match(js,/rqMount/)
  assert.ok(css.length>0)
  assert.deepEqual(await update({jsId,cssId}),{jsId,cssId})
  const changed=await update({jsId,cssId:'anterior'})
  assert.equal(changed.js,undefined)
  assert.ok(changed.css===css)
})
