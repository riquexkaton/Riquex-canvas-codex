import { clearThumbnails } from "./previewQueue";

export type PanelMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type PanelResponse = {
  data?: Record<string, unknown>;
  raw?: string;
  height?: number;
  message?: string;
  rollback?: string;
  error?: string;
  revision?: string;
};

declare global {
  interface Window {
    rqMount?: () => void
    rqRevision?: string
    rqView?: {x:number,y:number,zoom:number}
    rqDev: {enabled:boolean, status:string, toggle:()=>void}
    riquex: { request:(path:string,method:PanelMethod,body:object)=>Promise<PanelResponse>, send:(text:string)=>Promise<void> }
    rqScripts: Record<string,string>
  }
}
let resetId=''
try { resetId=localStorage.getItem('rq_reset_id') ?? '' } catch { /* Session only. */ }

export async function request(path: string, method: PanelMethod = 'GET', body: object = {}){
  const previous=resetId
  const response=await window.riquex.request(path.split('?')[0],method,method==='GET'?body:{...body,_resetId:previous})
  if(previous!==resetId)throw Error('Respuesta anterior al restablecimiento.')
  if(response.error) throw new Error(response.error)
  // Other panels observe the same generation on their next state sync.
  const state = response.data?.state as { resetId?: unknown } | undefined
  const next=path==='api/changes'?state?.resetId:
    path==='api/reset'||path.startsWith('api/state')?response.data?.resetId:undefined
  if(typeof next==='string' && next!==resetId){
    resetId=next
    window.rqRevision=''
    images.clear()
    pending.clear()
    clearThumbnails()
    window.dispatchEvent(new CustomEvent('rq:reset',{detail:{
      id:next,confirmed:path==='api/reset',cleanupPending:response.data?.cleanupPending
    }}))
  }
  return response
}
export async function apiFetch(path:string, init: { method?: PanelMethod; body?: string; headers?: HeadersInit } = {}){
  const method=init.method || 'GET'
  try {
    const body=init.body?JSON.parse(String(init.body)):{}
    const r=await request(path,method,body)
    if(r.message) {
      try { await window.riquex.send(r.message) }
      catch(error) {
        if(r.rollback) await request(r.rollback,'POST')
        if(r.rollback?.startsWith('api/comments/rollback/')){
          const saved=Boolean(r.data?.comment || r.data?.id)
          const reason=saved?'Guardado en el lote. No se pudo enviar a Codex.':'No se pudo enviar. Vuelve a intentarlo.'
          return new Response(JSON.stringify({reason,saved}),{status:400})
        }
        throw error
      }
    }
    return new Response(r.raw??JSON.stringify(r.data??{}),{status:200})
  }catch(e){
    const reason=e instanceof Error?e.message:String(e)
    return new Response(JSON.stringify({error:reason,reason}),{status:400})
  }finally{
    if(method!=='GET' && path!=='api/ui-context')window.dispatchEvent(new Event('rq:sync'))
  }
}


const images=new Map<string,string>()
const pending=new Set<string>()
export function apiUrl(path:string) {
  if(images.has(path))return images.get(path)!
  const placeholder='#rq-'+encodeURIComponent(path)
  if(!pending.has(path)){
    pending.add(path)
    request(path).then(({raw})=>{
      if(typeof raw!=='string')return
      images.set(path,raw)
      document.querySelectorAll('img').forEach(img=>{if(img.getAttribute('src')===placeholder)img.src=raw})
    }).catch(()=>{}).finally(()=>pending.delete(path))
  }
  return placeholder
}
