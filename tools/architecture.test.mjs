import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {declarationLine, sourceIndex} from './architecture/sources.mjs'
import {inspectGraph} from './architecture/graph.mjs'

const cli = fileURLToPath(new URL('./architecture.mjs', import.meta.url))
function problems(sources, assets = []) {
  const parse = sourceIndex(file => sources[file])
  return inspectGraph(new Set(Object.keys(sources)), parse, file => assets.includes(file)).problems
}

test('localiza declaraciones reales después de mover líneas en una función o clase', () => {
  const parse = sourceIndex(() => [
    "import {gone} from 'api'",
    'gone("describe")',
    '// const deleted = 0',
    'export function usePrompt() {',
    '  const submit = () => {}',
    '}',
    'class Dispatch { send() {} }'
  ].join('\n'))
  assert.equal(declarationLine(parse('a.ts'), 'gone'), undefined)
  assert.equal(declarationLine(parse('a.ts'), 'describe'), undefined)
  assert.equal(declarationLine(parse('a.ts'), 'deleted'), undefined)
  assert.equal(declarationLine(parse('a.ts'), 'usePrompt'), 4)
  assert.equal(declarationLine(parse('a.ts'), 'submit'), 5)
  assert.equal(declarationLine(parse('a.ts'), 'send'), 7)
})

test('separa ciclos de ejecución de referencias de tipos y también ve reexportaciones', () => {
  const sources = {
    'runtime/a.mjs': "export {b} from './b.mjs'",
    'runtime/b.mjs': "export const b = () => import('./a.mjs')"
  }
  assert.match(problems(sources).join('\n'), /Ciclo runtime\/a.*runtime\/b.*runtime\/a/)
  sources['runtime/b.mjs'] = "require('./a.mjs')"
  assert.match(problems(sources).join('\n'), /Ciclo/)
  assert.deepEqual(problems({
    'packages/shared/src/a.ts': "export {B} from './b.js'",
    'packages/shared/src/b.ts': "import {type A} from './a.js'; export type {A} from './a.js'"
  }), [])
})

test('una decisión tampoco admite infraestructura a través de otra regla pura', () => {
  const issues = problems({
    'runtime/review/decision.mjs': "import './evidence.mjs'",
    'runtime/review/evidence.mjs': "import 'node:fs/promises'",
    'runtime/review/manual.mjs': "import {chromium} from 'playwright-core'",
    'runtime/repairs/fix.mjs': "import '../review/manual.mjs'"
  }).join('\n')
  assert.match(issues, /Decisión.*evidence/)
  assert.match(issues, /Infraestructura.*node:fs/)
  assert.match(issues, /Infraestructura.*playwright-core/)
  assert.match(issues, /no publica cambios/)
})

test('solo el adaptador del runtime consume compilados y shared no reimporta su índice', () => {
  const sources = {
    'packages/shared/src/index.ts': "export * from './bridge/commands.js'",
    'packages/shared/src/bridge/commands.ts': "import 'zod'",
    'packages/bridge/src/index.ts': "import '@riquex/shared/bridge/commands'",
    'runtime/adapters/shared.mjs': "import '../../packages/shared/dist/index.js'"
  }
  assert.deepEqual(problems(sources), [])
  const issues = problems({...sources,
    'runtime/other.mjs': "import '../packages/shared/dist/index.js'",
    'packages/shared/src/bad.ts': "import {x} from '../src/index.js'; import 'react'",
    'packages/server/src/bad.ts': "import '@riquex/bridge'; import '@riquex/missing'"
  }).join('\n')
  for (const reason of ['Usa un adaptador','Reimportación','Contrato externo','Cruce de paquetes','sin resolver']) {
    assert.ok(issues.includes(reason), reason)
  }
})

test('sigue recursos inline y raw con rutas relativas a la hoja que los consume', () => {
  const sources = {
    'packages/canvas-ui/src/a.tsx': "import css from './a.css?inline'; import icon from './icon.svg?raw'; import shot from './ayuda.webp?inline'"
  }
  const assets = ['packages/canvas-ui/src/a.css', 'packages/canvas-ui/src/icon.svg', 'packages/canvas-ui/src/ayuda.webp']
  assert.deepEqual(problems(sources, assets), [])
  assert.equal(problems(sources).length, 3)
})

test('la consulta JSON sirve desde otro directorio y rechaza tareas ajenas al mapa', () => {
  const cwd = fileURLToPath(new URL('../runtime/', import.meta.url))
  const result = JSON.parse(execFileSync(process.execPath, [cli, 'acciones', '--json'], {cwd}))
  assert.ok(result.entries.some(e => e.symbol === 'decideReset' && e.line > 0))
  assert.ok(result.command.includes('runtime/reset-controls.test.mjs'))
  const bad = spawnSync(process.execPath, [cli, '__proto__'], {cwd, encoding:'utf8'})
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /Tarea desconocida/)
})

test('las vistas solo consumen tipos del store o pasan por su selector de función', () => {
  const sources = {
    'packages/canvas-ui/src/store/canvasStore.ts': 'export const useCanvasStore = () => {}',
    'packages/canvas-ui/src/features/canvas/selectors.ts': "import {useCanvasStore} from '../../store/canvasStore'",
    'packages/canvas-ui/src/components/View.tsx': "import type {CanvasState} from '../store/canvasStore'"
  }
  assert.deepEqual(problems(sources), [])
  const direct = "import {useCanvasStore} from '../store/canvasStore'"
  assert.match(problems({...sources, 'packages/canvas-ui/src/components/View.tsx':direct})[0], /selector/)
  const cycle = "import '../features/canvas/selectors'"
  assert.match(problems({...sources, 'packages/canvas-ui/src/store/other.ts':cycle})[0], /vistas/)
})
