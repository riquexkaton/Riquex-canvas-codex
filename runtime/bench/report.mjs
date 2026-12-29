// node runtime/bench/report.mjs single.jsonl dual.jsonl [--json]
import {readFileSync} from 'node:fs'
import {report} from './stats.mjs'

const args = process.argv.slice(2)
const rows = args.filter(arg => !arg.startsWith('--')).flatMap(file =>
  readFileSync(file,'utf8').trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)))
const result = report(rows)
if (args.includes('--json')) console.log(JSON.stringify(result))
else {
  console.log('Pares por escenario',result.pairs,'· Filas',result.rows)
  console.log('Milisegundos del panel más lento. El pico de memoria es compartido.')
  console.table(result.comparisons.map(({panels,size,cache,control:a,candidate:b,change}) => ({
    panels,size,cache,control:a.allMs.median,candidate:b.allMs.median,
    gain:change.allMs.reductionPct+'%',wins:change.allMs.wins,
    p95:b.allMs.p95,first:b.firstMs.median,visible:b.visibleMs.median,
    edit:b.editMs.median,peakMiB:b.peakMiB?.max,live:b.live.max,renders:b.renders.median
  })))
}
