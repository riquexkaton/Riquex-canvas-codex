// Estimate the size of a first read with both routes already known. The
// measurement is deterministic. It cannot tell how an agent would navigate.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {distribution} from '../distribution.mjs'
import {details, locate, sourceIndex} from './sources.mjs'

const root = new URL('../../', import.meta.url)
const normalize = source => source.replace(/\r\n/g, '\n')
const read = file => normalize(readFileSync(new URL(file, root), 'utf8'))
const bytes = file => Buffer.byteLength(read(file))
const parse = sourceIndex(read)
const tasks = JSON.parse(read('docs/architecture/tasks.json'))
const baseline = JSON.parse(read('docs/architecture/reading-3bbd6a9.json'))
const args = process.argv.slice(2)
if (args.includes('--verify-base')) {
  for (const [file, expected] of Object.entries(baseline.bytes)) {
    const source = execFileSync('git', ['show', baseline.commit + ':' + file], {
      cwd: fileURLToPath(root), encoding:'utf8'
    })
    assert.equal(Buffer.byteLength(normalize(source)), expected, file)
  }
}

function sample(entries, test, docs, size) {
  const keys = new Set(entries.map(entry => entry.split('#')[0]))
  const code = [...keys].reduce((sum, file) => sum + size(file), 0)
  const suite = size('runtime/' + test + '.test.mjs')
  assert.ok(code > 0 && suite > 0 && docs > 0)
  return {files:keys.size, code, suite, docs, total:code + suite + docs}
}

const rows = []
const currentDocs = bytes('AGENTS.md') + bytes('docs/architecture/overview.md')
for (const [id, previous] of Object.entries(baseline.tasks)) {
  const task = tasks[id]
  assert.ok(task, 'Falta la tarea ' + id)
  const entries = task.entries.map(entry => {
    const point = locate(entry, parse, file => existsSync(new URL(file, root)))
    assert.ok(point, entry)
    return point
  })
  // Credit the old checkout with a perfect path lookup, free of extra reads.
  const before = sample(previous.entries, previous.test, baseline.bytes['AGENTS.md'], file => baseline.bytes[file])
  const map = Buffer.byteLength(JSON.stringify(details(task, entries)) + '\n')
  const after = sample(task.entries, task.tests[0], currentDocs + map, bytes)
  rows.push({id, before, after})
}

const median = values => distribution(values).median
const delta = (a,b) => Math.round(1000 * (1 - b/a)) / 10
const summary = {}
for (const metric of ['files','code','suite','docs','total']) {
  const before = median(rows.map(row => row.before[metric]))
  const after = median(rows.map(row => row.after[metric]))
  summary[metric] = {before, after, reductionPct:delta(before, after)}
}
if (args.includes('--json')) {
  console.log(JSON.stringify({commit:baseline.commit, unit:'UTF-8 bytes, LF', summary, rows}))
} else {
  console.table(rows.map(({id, before, after}) => ({
    id, antes:before.total, ahora:after.total, archivos:after.files, código:after.code,
    prueba:after.suite, documentación:after.docs, reducción:delta(before.total,after.total) + '%'
  })))
  console.log('Medianas de lectura en bytes UTF-8 con LF. Se cuenta la primera suite completa por tarea.')
  console.table(summary)
}
