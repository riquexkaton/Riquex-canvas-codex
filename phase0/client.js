import {App} from '@modelcontextprotocol/ext-apps'
const app=new App({name:'Riquex Canvas',version:'0.1.0'})
window.hostApp=app
app.ontoolresult=r=>window.showFrame(r.structuredContent.frame)
app.connect().then(()=>{
  window.statusText('MCP · '+(app.getHostContext()?.displayMode||'conectado'))
  document.querySelector('#send').hidden=false
  document.querySelector('#expand').hidden=false
}).catch(()=>window.statusText('Sin conexión MCP'))
