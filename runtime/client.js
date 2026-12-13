import {App} from '@modelcontextprotocol/ext-apps'
const app=new App({name:'Riquex Canvas',version:'0.3.6'})
app.ontoolresult=()=>window.dispatchEvent(new Event('rq:sync'))
const ready=app.connect()
window.riquex={
  async request(path,method,body){
    await ready
    if(path==='api/changes'){
      body={...body,displayMode:app.getHostContext()?.displayMode??'unknown'}
    }
    const r=await app.callServerTool({name:'riquex_ui',arguments:{path,method,body}})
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
  const mode=app.getHostContext()?.displayMode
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
ready.then(updateLaunch)
