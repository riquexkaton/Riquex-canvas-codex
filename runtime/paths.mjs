import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Embedded assets use import.meta.url. The live panel and Vite need the real checkout.
export const aot=typeof RIQUEX_AOT!=='undefined' && RIQUEX_AOT
export const runtimeDir=aot
  ? resolve(dirname(process.execPath),'..')
  : fileURLToPath(new URL('.',import.meta.url))
