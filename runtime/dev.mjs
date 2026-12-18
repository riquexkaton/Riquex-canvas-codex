import {fork} from 'node:child_process'
import {resolve} from 'node:path'
import {aot,runtimeDir} from './paths.mjs'

const cwd=resolve(runtimeDir,'../packages/canvas-ui')
const execPath=aot ? process.env.RIQUEX_NODE || 'node' : process.execPath
let worker,latest,expiry
export function devUpdate({jsId,cssId}){
  if(!worker && latest?.error){
    const failure=latest
    latest=null
    return failure
  }
  if(!worker){
    // A compiled fork would otherwise relaunch the MCP server instead of Node.
    const child=fork(resolve(cwd,'dev-watch.mjs'),[],{cwd,execPath,stdio:['ignore','ignore','inherit','ipc'],execArgv:[]})
    worker=child
    latest=null
    child.on('message',bundle=>{if(worker===child)latest=bundle})
    child.on('error',err=>{if(worker===child)latest={error:err.message}})
    child.on('close',()=>{
      if(worker!==child)return
      worker=null
      if(!latest?.error)latest={error:'Vite se cerró. Comprueba Node y las dependencias de desarrollo.'}
    })
  }
  clearTimeout(expiry)
  expiry=setTimeout(stopDev,15000)
  expiry.unref()
  if(!latest)return {building:true}
  if(latest.error)return latest
  return {jsId:latest.jsId,cssId:latest.cssId,
    js:jsId===latest.jsId?undefined:latest.js,
    css:cssId===latest.cssId?undefined:latest.css}
}
export function stopDev(){
  clearTimeout(expiry)
  worker?.kill()
  worker=null
  latest=null
}
process.on('exit',stopDev)
