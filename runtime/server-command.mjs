import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {runtimeDir} from './paths.mjs'

export const binary=join(runtimeDir,'dist','riquex-canvas'+(process.platform==='win32'?'.exe':''))

export function checkBinary(file){
  const uri=execFileSync(file,['--check-panel'],{encoding:'utf8',timeout:10000,windowsHide:true,stdio:'pipe'}).trim()
  if(!/^ui:\/\/riquex\/canvas-[a-f0-9]{16}\.html$/.test(uri))throw Error('El ejecutable no devolvió la URI del panel.')
  return uri
}

export function serverCommand(mode='auto',file=binary){
  if(!['auto','node','aot'].includes(mode))throw Error('Elige --auto, --node o --aot.')
  if(mode!=='node'){
    try{
      checkBinary(file)
      return {command:file,args:[],env:{RIQUEX_NODE:process.execPath}}
    }catch(error){
      if(mode==='aot')throw error
      console.error('AOT no disponible. Se usará Node.',error.message)
    }
  }
  return {command:process.execPath,args:[join(runtimeDir,'main.mjs')]}
}
