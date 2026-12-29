// Score externally reviewed sessions. No model calls, prompt contents or
// generated patches are required. The fixed task IDs are the original cohort.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {distribution} from '../distribution.mjs'

const {tasks,commit} = JSON.parse(readFileSync(new URL('../../docs/architecture/reading-3bbd6a9.json',import.meta.url)))
const known = Object.keys(tasks)
const located = row => row.owner && row.invariant && row.test && row.files <= 5
const solved = row => row.firstPass && !row.outOfScope && !row.generated
const integer = value => Number.isSafeInteger(value) && value >= 0
const group = (rows, ids) => rows.filter(row => ids.includes(row.task))
const problem = row => row.task + '#' + row.attempt

function summarize(rows, ids) {
  const successes = rows.filter(located)
  const tasks = ids.filter(id => successes.filter(row => row.task === id).length >= 2).length
  return {
    tasks, total:ids.length, attempts:rows.length, located:successes.length,
    firstPass:rows.filter(solved).length, outOfScope:rows.filter(r=>r.outOfScope).length,
    generated:rows.filter(r=>r.generated).length,
    docsBytes:distribution(rows.map(r=>r.docsBytes)),
    missed:rows.filter(r=>!located(r)).map(problem), failed:rows.filter(r=>!solved(r)).map(problem)
  }
}

function compare(before, after) {
  const match = new Map(after.filter(located).map(r => [problem(r),r]))
  const pairs = before.filter(r=>located(r) && match.has(problem(r))).map(r=>[r,match.get(problem(r))])
  function measure(read) {
    if (!pairs.length || !pairs.flat().every(r=>integer(read(r)))) return null
    const [base,current] = [0,1].map(i=>distribution(pairs.map(pair=>read(pair[i]))).median)
    return {base,current,reductionPct:base ? Math.round(1000*(1-current/base))/10 : null}
  }
  return {pairs:pairs.length, bytes:measure(r=>r.codeBytes+r.docsBytes), tokens:measure(r=>r.tokens)}
}

export function score({base, candidate, configuration, reserved, rows}) {
  assert.equal(base,commit,'Referencia incorrecta')
  assert.ok(candidate && candidate!==base && configuration, 'Faltan revisión o configuración')
  assert.ok(Array.isArray(reserved) && reserved.length>=4, 'Faltan variantes reservadas')
  const ids = [...known,...reserved]
  assert.ok(ids.every(id=>/^[a-z0-9-]+$/.test(id)) && new Set(ids).size===ids.length, 'IDs de tareas inválidos')
  const seen = new Set(), sessions = new Set()
  for (const row of rows) {
    assert.ok([base,candidate].includes(row.revision) && ids.includes(row.task) &&
      [1,2,3].includes(row.attempt), 'Intento fuera de la matriz')
    const id = row.revision + '/' + problem(row)
    assert.ok(!seen.has(id), 'Intento duplicado ' + id)
    seen.add(id)
    for (const session of [row.locationSession,row.patchSession]) {
      assert.ok(typeof session==='string' && session && !sessions.has(session), 'Sesión repetida o ausente')
      sessions.add(session)
    }
    for (const key of ['owner','invariant','test','firstPass','outOfScope','generated'])
      assert.equal(typeof row[key], 'boolean', id + ' ' + key)
    for (const key of ['files','codeBytes','docsBytes'])
      assert.ok(integer(row[key]), id + ' ' + key)
    if (row.tokens!==undefined) assert.ok(integer(row.tokens), 'Tokens inválidos')
  }
  assert.equal(seen.size,ids.length*3*2,'La matriz debe incluir también los fallos')
  function cohort(list) {
    const all = group(rows,list)
    const a = all.filter(row=>row.revision===base), b = all.filter(row=>row.revision===candidate)
    return {base:summarize(a,list),candidate:summarize(b,list),context:compare(a,b)}
  }
  return {base,candidate,configuration,known:cohort(known),reserved:cohort(reserved)}
}

if (import.meta.main) console.log(JSON.stringify(score(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2))
