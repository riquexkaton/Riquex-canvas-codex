import assert from 'node:assert/strict'
import {distribution} from '../../tools/distribution.mjs'

const round = value => Math.round(value * 10) / 10
const sum = values => values.reduce((a,b) => a+b,0)
const totals = new Set(['requests','renders','fast','payloadKiB','cachedKiB'])
const metrics = ['firstMs','visibleMs','allMs','editMs','live','boards','peakMiB',...totals,
  'queueMs','requestStartMs','contextMs','navigationMs','readinessMs','fontsMs',
  'captureMs','transferMs','presentationMs']

// The two panels share one sampled Chromium peak. A round finishes when the
// slower panel finishes. Traffic, cache usage and capture counts are additive.
function combine(rows) {
  assert.ok(rows.every(r => r.peakMiB === rows[0].peakMiB), 'Pico de memoria inconsistente')
  return Object.fromEntries(metrics.map(key => {
    const values = rows.map(row => row[key]).filter(Number.isFinite)
    const value = !values.length ? null : totals.has(key) ? round(sum(values)) : Math.max(...values)
    return [key,value]
  }))
}

function summarize(rounds) {
  return Object.fromEntries(metrics.map(key => [key,distribution(rounds.map(row => row[key]))]))
}

const reduction = (a,b) => round(100 * (1 - b/a))

export function report(samples, {pairs = 10, sizes = [20,50,100], panels = [1,2]} = {}) {
  assert.ok(Number.isInteger(pairs) && pairs > 0 && samples.length, 'Sin pares')
  const priorCache = samples[0].priorCache
  assert.equal(typeof priorCache, 'boolean')
  const index = new Map()
  const key = (...ids) => JSON.stringify(ids)
  for (const row of samples) {
    assert.equal(row.priorCache, priorCache, 'No mezclar controles de caché distintos')
    assert.ok(Number.isInteger(row.live) && row.live >= 1 && row.live <= 5, 'Iframes fuera de presupuesto')
    assert.ok(row.boards > row.live && row.boards <= row.size, 'Faltan tarjetas')
    for (const name of ['firstMs','visibleMs','allMs','editMs',...totals]) {
      assert.ok(Number.isFinite(row[name]) && row[name] >= 0, 'Falta la métrica ' + name)
    }
    assert.ok(row.firstMs > 0 && row.firstMs <= row.visibleMs && row.visibleMs <= row.allMs, 'Tiempos incoherentes')
    assert.ok(row.fast <= row.renders && (!row.control || !row.fast), 'Control incorrecto')
    const id = key(row.size,row.panels,row.pair,row.cache,row.control,row.panel)
    assert.ok(!index.has(id), 'Muestra duplicada ' + id)
    index.set(id,row)
  }
  const comparisons = []
  for (const count of panels) for (const size of sizes) for (const cache of ['cold','warm']) {
    function collect(control) {
      return Array.from({length:pairs}, (_,i) => combine(Array.from({length:count}, (_,p) => {
        const id = key(size,count,i+1,cache,control,p+1)
        const row = index.get(id)
        assert.ok(row, 'Falta la muestra ' + id)
        index.delete(id)
        return row
      })))
    }
    const before = collect(true), after = collect(false)
    const control = summarize(before), candidate = summarize(after)
    const change = {}
    for (const name of ['firstMs','visibleMs','allMs','editMs','peakMiB']) {
      if (!control[name]?.median || !candidate[name]) continue
      const wins = after.filter((row,i) => row[name] < before[i][name]).length
      change[name] = {reductionPct:reduction(control[name].median,candidate[name].median), wins}
    }
    comparisons.push({panels:count,size,cache,control,candidate,change})
  }
  assert.equal(index.size,0,'Hay muestras fuera de la matriz')
  return {pairs,priorCache,rows:samples.length,comparisons}
}
