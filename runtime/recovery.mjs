import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'

const active=new WeakMap()
function localClient(){
 const token=location.hash.slice(1)||sessionStorage.getItem('rq')
 sessionStorage.setItem('rq',token)
 history.replaceState(null,'','/')
 window.rqDev={enabled:false,status:'Local',toggle:()=>alert('Disponible en el panel nativo')}
 const tag=document.createElement('button')
 tag.style.cssText='position:fixed;bottom:12px;right:14px;z-index:99999;background:#352f49;color:white;border-radius:20px;padding:7px 12px'
 tag.textContent='Modo local · Conectado'
 tag.onclick=()=>location.reload()
 document.body.append(tag)
 window.riquex={
  async request(path,method='GET',body={}){
   try{
    const r=await fetch('/rpc',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({path,method,body})})
    if(!r.ok)throw Error('Sesión local no disponible')
    tag.textContent='Modo local · Conectado'
    return await r.json()
   }catch(e){tag.textContent='Sin conexión · Recargar';throw e}
  },
  async send(text){
   const dialog=document.createElement('dialog')
   dialog.style.cssText='margin:auto;padding:20px;border-radius:18px;background:#222034;color:white'
   dialog.innerHTML='<p>Copia la solicitud y pégala en el chat de Codex</p><textarea readonly style="display:block;width:40vw;height:28vh;margin:14px 0"></textarea><button>Copiar solicitud</button> · <button>Cancelar</button>'
   dialog.querySelector('textarea').value=text
   document.body.append(dialog)
   dialog.showModal()
   return new Promise((resolve,reject)=>{
    dialog.onclose=()=>{dialog.remove();dialog.returnValue==='ok'?resolve():reject(Error('Envío cancelado'))}
    dialog.querySelector('button').onclick=async()=>{
     try{await navigator.clipboard.writeText(text);dialog.close('ok')}
     catch{dialog.querySelector('textarea').select();dialog.querySelector('button').textContent='Confirmar copia manual';dialog.querySelector('button').onclick=()=>dialog.close('ok')}
    }
    dialog.querySelector('button:last-child').onclick=()=>dialog.close()
   })
  }
 }
}
export async function recovery(w,page){
 if(active.has(w))return active.get(w)
 const start=page.indexOf('<riquex-client hidden>')
 const end=page.indexOf('<!--rq-end-->')
 if(start<0||end<start)throw Error('Ejecuta node runtime/pack.mjs')
 const html=page.slice(0,start)+'<script>('+localClient.toString()+')()</script>'+page.slice(end)
 const key=randomBytes(32).toString('hex')
 let origin
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Referrer-Policy','no-referrer')
  if('http://'+req.headers.host!==origin)return res.writeHead(403).end()
  if(req.method==='GET'&&req.url==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
  if(req.url!=='/rpc'||req.method!=='POST'||req.headers.origin!==origin||req.headers.authorization!=='Bearer '+key)return res.writeHead(403).end()
  res.setHeader('Content-Type','application/json')
  try{
   let raw=''
   req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>16000000)return res.writeHead(413).end()}
   const {path,method,body}=JSON.parse(raw)
   if(!['GET','POST','PATCH','DELETE'].includes(method)||!path.startsWith('api/')&&!path.startsWith('preview/'))throw Error('Solicitud inválida')
     // As in the MCP panel, a read-only thumbnail must not block edits or navigation.
     const request=()=>w.request(path,method,body)
     const thumbnail=method==='GET' && /^api\/prototypes\/[^/]+\/thumbnail$/.test(path)
     res.end(JSON.stringify(await (thumbnail ? request() : w.run(request))))
  }catch(e){res.end(JSON.stringify({error:e.message}))}
 })
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
 origin='http://127.0.0.1:'+server.address().port
 const url=origin+'/#'+key
 active.set(w,url)
 server.unref()
 setTimeout(()=>{active.delete(w);server.close()},8*3600000).unref()
 return url
}
