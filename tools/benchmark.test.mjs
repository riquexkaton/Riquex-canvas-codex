import test from 'node:test'
import assert from 'node:assert/strict'
import {distribution} from './distribution.mjs'
import {report} from '../runtime/bench/stats.mjs'

const options = {sizes:[20], panels:[2], pairs:2}
function samples() {
  const rows = []
  for (const pair of [1,2]) for (const cache of ['cold','warm'])
    for (const control of [true,false]) for (const panel of [1,2]) {
      const scale = control ? 2 : 1
      rows.push({size:20,panel,panels:2,pair,cache,control,priorCache:true,
        boards:18,live:4,requests:14,firstMs:10,visibleMs:100*scale,
        allMs:(100+pair+panel)*scale, editMs:30,peakMiB:200, cachedKiB:150,
        payloadKiB:120, renders:cache==='cold'?14:0, fast:control||cache==='warm'?0:14})
    }
  return rows
}

test('calcula la mediana par y el p95 sin inventar muestras faltantes', () => {
  assert.deepEqual(distribution([2,7,1,5,null]), {n:4,median:3.5,p95:7,min:1,max:7})
  assert.equal(distribution([null,null]), null)
  assert.equal(distribution(Array.from({length:20},(_,i)=>i+1)).p95,19)
})

test('el par de conversaciones cuenta una sola vez y espera al panel más lento', () => {
  const {comparisons:[cold,warm]} = report(samples().reverse(), options)
  assert.equal(cold.candidate.allMs.n, 2)
  assert.equal(cold.candidate.allMs.median, 103.5)
  assert.equal(cold.candidate.peakMiB.median, 200)
  assert.equal(cold.candidate.renders.median, 28)
  assert.equal(warm.candidate.renders.median, 0)
  assert.deepEqual(cold.change.allMs, {reductionPct:50,wins:2})
})

test('impide mezclar controles o comunicar mejoras con pares incompletos', () => {
  const rows = samples()
  assert.throws(() => report(rows.slice(1), options), /Falta la muestra/)
  assert.throws(() => report([...rows,rows[0]], options), /duplicada/)
  for (const [patch,error] of [[{priorCache:false},/mezclar/],[{live:6},/Iframes/],
      [{peakMiB:201},/Pico/],[{fast:1},/Control/],[{allMs:null},/métrica/]]) {
    assert.throws(() => report([{...rows[0],...patch},...rows.slice(1)], options),error)
  }
})
