import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdir,readdir,rename,rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {basename,dirname,join} from 'node:path'
import {binary,checkBinary} from './server-command.mjs'
import {runtimeDir} from './paths.mjs'

const bun=createRequire(import.meta.url).resolve('bun/bin/bun.exe')
const assets=[
  'runtime/canvas.html','market/plugins/riquex-canvas/assets/logo.svg',
  'packages/bridge/dist','packages/prototype-kit/dist','packages/canvas-ui/src/fonts'
]
const dist=dirname(binary)
const staged=join(dist,randomUUID()+'-'+basename(binary))

async function publish(){
  try{await rename(staged,binary)}
  catch(error){
    // Windows lets us rename a running server but not replace its file.
    if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error
    const previous=join(dist,'riquex-'+randomUUID()+'.old.exe')
    await rename(binary,previous)
    try{await rename(staged,binary)}
    catch(error){
      await rename(previous,binary)
      throw error
    }
  }
  // An old executable may stay locked until the next Codex restart.
  if(process.platform==='win32')for(const file of await readdir(dist)){
    if(/^riquex-[a-f0-9-]{36}\.old\.exe$/.test(file)){
      await rm(join(dist,file),{force:true}).catch(error=>{
        if(!['EPERM','EBUSY','EACCES'].includes(error.code))console.warn(error.message)
      })
    }
  }
}

await mkdir(dist,{recursive:true})
try{
  execFileSync(bun,[
    'compile','./runtime/main.mjs','--define','RIQUEX_AOT=true',
    // Only the Node worker imports Vite and its platform-specific dependencies.
    '--external','vite',
    ...assets.flatMap(file=>['--asset','./'+file]),'--outfile',staged
  ],{cwd:join(runtimeDir,'..'),stdio:'inherit'})
  const uri=checkBinary(staged)
  await publish()
  console.log('Riquex Canvas AOT',binary,uri)
}finally{
  await rm(staged,{force:true})
}
