import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {connectTestServer,modes} from './test-client.mjs'
import {applyChanges} from './review.mjs'
import {edits,hints,failures,photo,titleChange} from './fixtures/edits.mjs'

async function measure(call,first){
  let state=first,finish
  const {suggestedPatch:proposal,id}=first
  try{
    if(proposal){
      const edit=proposal.proposalId?{proposalId:proposal.proposalId}:{patches:proposal.patches}
      state=await call('riquex_review',{id,ticket:state.ticket,action:'patch',...edit})
    }
  }finally{
    finish=await call('riquex_review',{id,ticket:state.ticket,action:'finish'})
  }
  const stored=await call('riquex_context',{id})
  const clean=finish.quality==='checked'&&!finish.pending&&!state.incomplete&&state.evidence?.length>0&&
    state.total===0&&!state.delta?.new&&stored.prototypes.some(p=>p.id===id&&p.generationStatus==='ready')
  return {state,finish,stored,clean}
}

for(const mode of modes)test('Encargos MCP · '+mode,async t=>{
  const server=await connectTestServer(t,mode)
  const client=key=>(name,args)=>server.call(name,args,key)
  for(const [key,base,before,after,category] of edits)await t.test('Historial · '+key,async()=>{
    const call=client('edicion-'+key)
    const {id}=await call('riquex_begin',{action:'create',title:'Estudio',requirements:{responsive:true}})
    const previous=await measure(call,await call('riquex_frame',{id,html:base}))
    assert.ok(previous.clean,JSON.stringify(previous.state.findings))
    assert.equal(previous.stored.html,base)
    const patches=[{before,after},titleChange]
    const first=await call('riquex_frame',{id,baseVersion:previous.stored.baseVersion,patches})
    const {clean,state,stored}=await measure(call,first)
    const proposal=first.suggestedPatch
    assert.ok(first.findings.some(f=>f[1]===category),JSON.stringify(first.findings))
    assert.ok(proposal&&clean,JSON.stringify(state.findings))
    if(key==='imagen'){
      assert.ok(proposal.proposalId)
      assert.equal(proposal.asset.sha256,createHash('sha256').update(Buffer.from(photo.split(',')[1],'base64')).digest('hex'))
      assert.equal(proposal.patches,undefined)
      assert.ok(Buffer.byteLength(JSON.stringify(proposal))<2048)
    }
    const expected=applyChanges(base,[titleChange])
    if(key==='tipografia'){
      assert.ok(stored.html.includes('TallerImpreso923')&&state.verification.verified>=2)
      assert.equal(stored.html,applyChanges(applyChanges(base,patches),proposal.patches))
    }else assert.equal(stored.html,expected)
    assert.ok(stored.html.includes(titleChange.after))
  })
  for(const [key,html,requirements] of hints)await t.test('Pista local · '+key,async()=>{
    const call=client('pista-'+key)
    const {id}=await call('riquex_begin',{action:'create',title:'Estudio',requirements})
    const first=await call('riquex_frame',{id,html})
    const {clean,stored,state}=await measure(call,first)
    assert.ok(clean,JSON.stringify(state.findings))
    if(key==='dependencia'){
      assert.ok(state.verification.verified>=2)
      assert.equal(stored.html,html)
    }else{
      assert.ok(first.total>0&&first.suggestedPatch)
      assert.equal(stored.html,applyChanges(html,first.suggestedPatch.patches))
    }
  })
  for(const [key,html,category,prompt] of failures)await t.test('Conservar pendiente · '+key,async()=>{
    const call=client('rechazo-'+key)
    const {id}=prompt?(await call('riquex_ui',{path:'api/prompt',method:'POST',body:{prompt,intentMode:'create'}})).data.prototype:
      await call('riquex_begin',{action:'create',title:'Estudio'})
    const first=await call('riquex_frame',{id,html})
    const {clean,stored,state,finish}=await measure(call,first)
    assert.ok(first.findings.some(f=>f[1]===category),JSON.stringify(first.findings))
    assert.ok(!clean&&finish.pending>0&&finish.quality!=='checked')
    assert.equal(stored.html,html)
    if(key==='imagen')assert.ok(first.suggestedPatch&&state.proposalRejected)
    else assert.equal(first.suggestedPatch,undefined)
    if(prompt)assert.ok(stored.requirements.preserveFontFamily)
  })
})
