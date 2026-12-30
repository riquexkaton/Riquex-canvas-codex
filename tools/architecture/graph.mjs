import {posix} from 'node:path'
import {imports} from './sources.mjs'

const area = file => file.startsWith('runtime/') ? 'runtime' : file.split('/')[1]
const builtPackage = /^(packages\/[^/]+)\/dist\/(.+)\.js$/
const asset = /\.(css|png|svg|webp|woff2?)(?:\?.*)?$/

function resolve(file, spec, files) {
  const name = spec.startsWith('.') ? posix.join(posix.dirname(file), spec) :
    spec.replace(/^@riquex\/([^/]+)$/, 'packages/$1/src/index.ts')
      .replace(/^@riquex\/shared\//, 'packages/shared/src/')
  const target = name.replace(builtPackage, '$1/src/$2.ts')
  return [target, target+'.ts', target+'.tsx', target+'.js', target+'.mjs', target+'/index.ts',
    target+'/index.tsx', target.replace(/\.js$/, '.ts')].find(f => files.has(f))
}

// These modules run on plain observations. Even an indirect dependency must
// stay within this closed set. The runtime type check covers every member.
export const rules = new Set([
  'runtime/review/decision.mjs', 'runtime/review/evidence.mjs', 'runtime/review/proposals.mjs',
  'runtime/verification/controls/decision.mjs', 'runtime/verification/font-decision.mjs',
  'runtime/verification/javascript.mjs'
])

export function inspectGraph(files, parse, hasAsset) {
  const problems = []
  const graph = new Map()
  for (const file of files) {
    const edges = []
    const portion = area(file)
    for (const {spec, typeOnly} of imports(parse(file))) {
      const forbid = why => problems.push(why+'  '+file+' → '+spec)
      if (spec.startsWith('.') && (asset.test(spec) || spec.endsWith('?raw'))) {
        const resource = posix.join(posix.dirname(file), spec.split('?')[0])
        if (!hasAsset(resource)) forbid('Recurso inexistente')
        if (rules.has(file)) forbid('Recurso en una decisión')
        continue
      }
      const target = resolve(file, spec, files)
      const destination = target && area(target)
      if (target && !typeOnly) edges.push(target)
      if (!target && (spec.startsWith('.') || spec.startsWith('@riquex/'))) forbid('Importación local sin resolver')
      if (destination === portion && target.endsWith('/src/index.ts')) forbid('Reimportación del índice')
      if (target === 'packages/canvas-ui/src/store/canvasStore.ts' &&
          !typeOnly && file.endsWith('.tsx') && file !== 'packages/canvas-ui/src/main.tsx') {
        forbid('Usa el selector o la acción de la función del panel')
      }
      if (file.startsWith('packages/canvas-ui/src/store/') &&
          target?.startsWith('packages/canvas-ui/src/features/')) forbid('El estado no depende de vistas')
      if (destination && destination !== portion) {
        if (portion === 'runtime') {
          const built = posix.join(posix.dirname(file), spec)
          if (!file.startsWith('runtime/adapters/') || !builtPackage.test(built) ||
              !['shared','server'].includes(destination)) forbid('Usa un adaptador del runtime')
        } else if (destination !== 'shared' || !spec.startsWith('@riquex/shared')) {
          forbid('Cruce de paquetes')
        }
      }
      if (portion === 'shared' && !target && spec !== 'zod') forbid('Contrato externo')
      if (rules.has(file) && !rules.has(target)) forbid('Decisión con dependencias externas')
      if (file.startsWith('runtime/review/') && (
        /^(?:node:)?(?:fs|path)(?:\/|$)|^@modelcontextprotocol\/|^playwright|^react(?:\/|$)/.test(spec) ||
        /^runtime\/(?:workspace|transport|preview|adapters\/(?!shared\.mjs))/.test(target ?? '')
      )) forbid('Infraestructura en revisión')
      if (/^runtime\/(?:repairs|verification)\//.test(file) &&
          /^runtime\/(?:review(?:\/|\.mjs)|frames\/save|transport\/|workspace\/)/.test(target ?? ''))
        forbid('Una sonda o reparación no publica cambios')
    }
    graph.set(file, edges)
  }
  const complete = new Set()
  function visit(file, stack) {
    if (complete.has(file)) return
    if (stack.includes(file)) {
      problems.push('Ciclo '+[...stack.slice(stack.indexOf(file)),file].join(' → '))
      return
    }
    for (const next of graph.get(file)) visit(next, [...stack, file])
    complete.add(file)
  }
  for (const file of files) visit(file, [])
  return {graph, problems}
}
