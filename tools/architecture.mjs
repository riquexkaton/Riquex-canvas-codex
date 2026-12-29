// Source-only navigation. No build, design documents, local storage or network needed.
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {details, locate, sourceIndex} from './architecture/sources.mjs'
import {inspectGraph, rules} from './architecture/graph.mjs'

const root = new URL('../', import.meta.url)
const path = f => fileURLToPath(new URL(f, root))
const read = f => readFileSync(path(f), 'utf8')
const tasks = JSON.parse(read('docs/architecture/tasks.json'))
const suites = JSON.parse(read('docs/architecture/suites.json'))
const args = process.argv.slice(2).filter(arg => arg !== '--')
const check = args.includes('--check')
const query = args.find(a => !a.startsWith('-'))
const problems = []
const parse = sourceIndex(read)
const asJson = args.includes('--json')
function walk(folder) {
  return readdirSync(path(folder), {withFileTypes:true}).flatMap(entry => {
    const file = folder + '/' + entry.name
    if (entry.isDirectory()) return ['node_modules','dist','.git'].includes(entry.name) ? [] : walk(file)
    return /\.[cm]?[jt]sx?$/.test(file) ? [file] : []
  })
}
function checkSuites() {
  const all = Object.values(suites).flat()
  for (const name of all) {
    if (all.indexOf(name) !== all.lastIndexOf(name)) problems.push('Suite duplicada ' + name)
    if (!existsSync(path('runtime/' + name + '.test.mjs'))) problems.push('Suite inexistente ' + name)
  }
  for (const file of walk('runtime').filter(f => f.endsWith('.test.mjs'))) {
    if (!all.includes(file.slice('runtime/'.length, -'.test.mjs'.length))) problems.push('Suite sin clasificar ' + file)
  }
}

function checkLinks() {
  const indexes = ['AGENTS.md','README.md','packages/canvas-ui/DESIGN.md',
    ...readdirSync(path('docs/architecture/')).filter(name => name.endsWith('.md')).map(name => 'docs/architecture/' + name)]
  for (const file of indexes) {
    for (const [,link] of read(file).matchAll(/\]\(([^\s:#)]+)(?:#[^)]*)?\)/g)) {
      const url = new URL(link, new URL(file,root))
      if (!url.href.startsWith(root.href) || !existsSync(url)) problems.push('Enlace roto ' + file + ' → ' + link)
    }
  }
}

function checkGraph() {
  const roots = ['runtime','packages/shared/src','packages/server/src','packages/canvas-ui/src','packages/bridge/src']
  const files = new Set([...roots.flatMap(walk), 'packages/prototype-kit/build.mjs'].filter(f =>
    !f.endsWith('.test.mjs') && !f.startsWith('runtime/fixtures/') && !f.startsWith('runtime/bench/') && !/^runtime\/(test-client|benchmark|canvas-perf|engine-(audit|fixtures|validation))\.mjs$/.test(f)))
  problems.push(...inspectGraph(files, parse, file => existsSync(path(file))).problems)
  const typed = JSON.parse(read('runtime/tsconfig.rules.json')).include
  for (const file of rules) {
    if (!files.has(file) || !typed.includes(file.slice('runtime/'.length))) problems.push('Regla sin verificar ' + file)
  }
  console.log(files.size + ' módulos · ' + Object.keys(tasks).length + ' tareas · ' + Object.values(suites).flat().length + ' suites')
}

if (check) {
  checkSuites()
  checkLinks()
  checkGraph()
}
if (asJson && !query && !check) console.log(JSON.stringify(tasks))
if (query && !Object.hasOwn(tasks, query)) problems.push('Tarea desconocida ' + query)
for (const [id, task] of Object.entries(tasks)) {
  if (!check && !query && !asJson) console.log(id.padEnd(16), task.symptom)
  if (!check && query !== id) continue
  if (!task.rule || !task.entries.length || task.entries.length > 3 || !task.tests.length) problems.push('Entrada incompleta ' + id)
  const entries = task.entries.map(entry => {
    const point = locate(entry, parse, f => existsSync(path(f)))
    if (!point) problems.push(id + ' sin símbolo ' + entry)
    return point
  })
  for (const name of task.tests) if (!Object.values(suites).flat().includes(name)) problems.push(id + ' sin prueba ' + name)
  if (query === id && !problems.length) {
    const result = details(task, entries)
    if (asJson) console.log(JSON.stringify(result))
    else console.log([task.symptom, task.rule,
      ...entries.map(({file, symbol, line}) => file + ':' + line + '  ' + symbol), result.command].join('\n'))
  }
}
if (problems.length) {
  for (const reason of problems) console.error(reason)
  process.exitCode = 1
}
