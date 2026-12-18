import {hasFloatingComposer} from './prompt-layout.mjs'
import {App} from '@modelcontextprotocol/ext-apps'
const app=new App({name:'Riquex Canvas',version:'0.6.0'})
app.ontoolresult=()=>window.dispatchEvent(new Event('rq:sync'))
const badge=document.createElement('button')
badge.style.cssText='position:fixed;top:12px;right:16px;z-index:999999;background:#322c49;color:white;padding:9px 14px;border-radius:20px'
badge.hidden=true
document.body.append(badge)
function unavailable(){
 badge.hidden=false
 badge.textContent='Sin conexión con Codex · Reintentar'
 badge.onclick=()=>location.reload()
}
const startupTimer=setTimeout(unavailable,8000)
const ready=app.connect()
ready.then(()=>{clearTimeout(startupTimer);badge.hidden=true},unavailable)
window.riquex={
  async request(path,method,body){
    await ready
    if(path==='api/changes'){
      body={...body,displayMode:app.getHostContext()?.displayMode??'unknown'}
    }
    let r
    const readOnly=method==='GET'||path==='api/changes'
    for(let attempt=0;;attempt++){
      try{
        r=await app.callServerTool({name:'riquex_ui',arguments:{path,method,body}})
        if(readOnly)badge.hidden=true
        break
      }catch(error){
        if(!readOnly)throw error
        if(attempt>=2){unavailable();throw error}
        await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)))
      }
    }
    if(r.isError||!r.structuredContent)throw Error(r.content?.[0]?.text||'Codex no respondió')
    return r.structuredContent
  },
  async send(text){
    await ready
    const r=await app.sendMessage({role:'user',content:[{type:'text',text}]})
    if(r.isError)throw Error('Codex rechazó el envío')
  }
}


const launch=document.createElement('button')
launch.type='button'
launch.hidden=true
launch.style.cssText='position:fixed;right:14px;bottom:14px;z-index:2147483647;border:1px solid #ffffff70;border-radius:22px;padding:9px 15px;background:#d6cdff;color:#221d39;font:600 13px "Google Sans Flex",sans-serif;cursor:pointer;box-shadow:0 2px 12px #0003'
document.body.append(launch)
function updateLaunch(){
  const context=app.getHostContext()
  const mode=context?.displayMode
  const root = document.documentElement
  const floating = hasFloatingComposer(context, window.innerWidth, window.outerWidth || screen.availWidth)
  if (root.hasAttribute('data-rq-floating') !== floating) {
    root.toggleAttribute('data-rq-floating', floating)
    window.dispatchEvent(new Event('rq:prompt-layout'))
  }
  launch.hidden=mode==='fullscreen'||(!mode&&window.innerHeight>360)
  launch.textContent='Abrir Riquex Canvas ↗'
}
launch.onclick=async()=>{
  if(launch.disabled)return
  launch.disabled=true
  try{
    const result=await app.requestDisplayMode({mode:'fullscreen'})
    if(result.mode!=='fullscreen')throw Error()
    launch.hidden=true
  }catch{
    launch.textContent='Usa ↗ junto al título de Riquex'
  }finally{launch.disabled=false}
}
app.onhostcontextchanged=updateLaunch
window.addEventListener('resize',updateLaunch)
ready.then(updateLaunch,unavailable)

// Keep this controller outside React so it survives UI rebuilds.
const sheet=document.getElementById('rq-ui')
const version=window.rqVersion
let generation=0, timer, changed=false
const off='Actualiza la interfaz al guardar cambios locales.'
const dev=window.rqDev={enabled:false,status:off,toggle(){
  setDeveloperMode(!dev.enabled)
  window.riquex.request("api/settings","PATCH",{developerMode:dev.enabled}).catch(()=>report("No se pudo guardar el modo desarrollador"))
}}
window.addEventListener('rq:reset',()=>setDeveloperMode(false))
function setDeveloperMode(enabled){
  dev.enabled=enabled
  generation++
  clearTimeout(timer)
  if(dev.enabled){
    report('Conectando con Vite…')
    poll(generation)
  }else report(changed?'Recarga detenida. Se conserva la última vista.':off)
}
window.riquex.request("api/settings","GET",{}).then(({data})=>{
  if(!generation && data?.developerMode)setDeveloperMode(true)
}).catch(()=>{})
function report(status){
  if(status===dev.status)return
  dev.status=status
  window.dispatchEvent(new Event('rq:dev'))
}
async function poll(key){
  if(key!==generation)return
  try{
    if(document.hidden)return
    const update=await window.riquex.request('api/dev-update','GET',{...version})
    if(key!==generation)return
    if(update.error)throw Error(update.error)
    if(update.building)return
    if(update.js){
      const previous=window.rqMount
      const script=document.createElement('script')
      script.textContent=update.js
      document.body.append(script)
      script.remove()
      if(window.rqMount===previous)throw Error('No se pudo montar la interfaz.')
      version.jsId=update.jsId
      changed=true
    }
    if(update.css!==undefined){
      sheet.textContent=update.css
      version.cssId=update.cssId
      changed=true
    }
    report(changed?'Cambios aplicados · En vivo':'Conectado · En vivo')
  }catch(error){
    report('Error de recarga · '+error.message.slice(0,160))
  }finally{
    if(key===generation)timer=setTimeout(()=>poll(key),1000)
  }
}
