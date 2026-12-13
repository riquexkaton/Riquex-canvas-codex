import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('../packages/canvas-ui/',import.meta.url))
let worker,latest,expiry
export function devUpdate({jsId,cssId}){
  if(!worker){
    const child=fork('dev-watch.mjs',[],{cwd,stdio:['ignore','ignore','inherit','ipc'],execArgv:[]})
    worker=child
    latest=null
    child.on('message',bundle=>{if(worker===child)latest=bundle})
    child.on('error',err=>{if(worker===child)latest={error:err.message}})
    child.on('exit',()=>{if(worker===child)worker=null})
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
