import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {score} from './architecture/trials.mjs'

function synthetic() {
  const {commit:base,tasks} = JSON.parse(readFileSync(new URL('../docs/architecture/reading-3bbd6a9.json',import.meta.url)))
  const candidate='fixture', reserved=['case-a','case-b','case-c','case-d'], rows=[]
  for (const revision of [base,candidate]) for (const task of [...Object.keys(tasks),...reserved])
    for (const attempt of [1,2,3]) {
      rows.push({revision,task,attempt,locationSession:'l'+rows.length,patchSession:'p'+rows.length,
        owner:true,invariant:true,test:true,files:4,codeBytes:revision===base?90:60,
        docsBytes:10,firstPass:true,outOfScope:false,generated:false})
    }
  return {configuration:'fixture',base,candidate,reserved,rows}
}

test('el ensayo de lectura no atribuye tokens a los bytes y conserva las tareas fallidas', () => {
  const data=synthetic()
  const rows=data.rows.filter(r=>r.revision===data.candidate)
  rows[0].files=6
  rows[1].invariant=false
  rows[2].outOfScope=true
  rows.at(-1).generated=true
  const result=score(data)
  assert.equal(result.known.candidate.tasks,11)
  assert.equal(result.known.candidate.firstPass,35)
  assert.equal(result.reserved.candidate.firstPass,11)
  assert.equal(result.known.context.pairs,34)
  assert.deepEqual(result.known.context.bytes,{base:100,current:70,reductionPct:30})
  assert.equal(result.known.context.tokens,null)
  for(const row of data.rows)row.tokens=42
  assert.equal(score(data).reserved.context.tokens.reductionPct,0)
})

test('exige intentos separados para orientarse y corregir, incluidos los fallos',()=>{
  const data=synthetic(), {rows}=data
  assert.throws(()=>score({...data,rows:rows.slice(1)}),/fallos/)
  assert.throws(()=>score({...data,rows:[...rows,rows[0]]}),/duplicado/)
  assert.throws(()=>score({...data,reserved:data.reserved.slice(1)}),/reservadas/)
  rows[1].patchSession=rows[0].locationSession
  assert.throws(()=>score(data),/Sesión repetida/)
})
