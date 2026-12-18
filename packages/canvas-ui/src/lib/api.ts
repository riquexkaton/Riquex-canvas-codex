import {useEffect,useState} from 'react'
import {clearThumbnails,documents} from './previewQueue'

declare global {
  interface Window {
    rqMount?: () => void
    rqRevision?: string
    rqView?: {x:number,y:number,zoom:number}
    rqDev: {enabled:boolean, status:string, toggle:()=>void}
    riquex: { request:(path:string,method:string,body:any)=>Promise<any>, send:(text:string)=>Promise<void> }
    rqScripts: Record<string,string>
  }
}
let revision=window.rqRevision ?? ''
let resetId=''
try { resetId=localStorage.getItem('rq_reset_id') ?? '' } catch { /* Session only. */ }

async function request(path:string,method='GET',body:any={}){
  const previous=resetId
  const response=await window.riquex.request(path.split('?')[0],method,method==='GET'?body:{...body,_resetId:previous})
  if(previous!==resetId)throw Error('Respuesta anterior al restablecimiento.')
  if(response.error) throw new Error(response.error)
  // Other panels observe the same generation on their next state sync.
  const next=path==='api/changes'?response.data?.state?.resetId:
    path==='api/reset'||path.startsWith('api/state')?response.data?.resetId:undefined
  if(typeof next==='string' && next!==resetId){
    resetId=next
    revision=window.rqRevision=''
    images.clear()
    pending.clear()
    clearThumbnails()
    window.dispatchEvent(new CustomEvent('rq:reset',{detail:{
      id:next,confirmed:path==='api/reset',cleanupPending:response.data.cleanupPending
    }}))
  }
  return response
}
export async function apiFetch(path:string, init:RequestInit={}){
  const method=init.method || 'GET'
  try {
    const body=init.body?JSON.parse(String(init.body)):{}
    if(path==='api/changes')body.revision=revision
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
    if(r.revision) window.rqRevision=revision=r.revision
    return new Response(r.raw??JSON.stringify(r.data??{}),{status:200})
  }catch(e){
    const reason=e instanceof Error?e.message:String(e)
    return new Response(JSON.stringify({error:reason,reason}),{status:400})
  }finally{
    if(method!=='GET' && path!=='api/ui-context')window.dispatchEvent(new Event('rq:sync'))
  }
}

export function usePreview(id:string|undefined, token:number, freeze:boolean, miniature=false) {
  return usePreviewDocument(id,token,{freeze,miniature})?.html
}

type PreviewDocument = {
  id: string
  token: number
  navigation: number
  html: string
  kind: 'loader' | 'design' | 'error'
}

// Resolve theme colors in the shell because a sandboxed srcdoc cannot inherit them.
function previewErrorHtml() {
  const probe = document.createElement("span")
  document.body.append(probe)
  const tone = (token: string) => {
    probe.style.color = "var(--cs-" + token + ")"
    return getComputedStyle(probe).color
  }
  const background = tone("shell")
  const text = tone("ink")
  probe.remove()
  return `<!doctype html><html lang="es"><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:${background};color:${text};font:14px/1.5 system-ui;text-align:center"><p role="alert">No se pudo cargar el frame.<br>Vuelve a cargar la vista desde el menú del frame.</p></body></html>`
}

export function usePreviewDocument(
  id: string | undefined, token: number,
  {freeze, miniature=false, artboard=false, priority=0}: {freeze: boolean; miniature?: boolean; artboard?: boolean; priority?: number}
) {
  const [doc,setDoc]=useState<PreviewDocument>()
  useEffect(()=>{
    let live = true
    if (!id) { setDoc(undefined); return }
    // Priority affects scheduling only. Selecting an already loaded board
    // must not fetch the document again or restart its navigation.
    const cancel = documents.schedule({ priority, run: async () => {
      try {
        let { raw } = await request('preview/' + id, 'GET', { freeze, artboard })
        if (!live) return
        const kind = raw.includes('data-rq-loader="true"') ? 'loader' : 'design'
        // Miniatures must not send selection or geometry events to the editor.
        if (miniature) raw = raw.replace('<script src="../../__bridge/inspector-bridge.js"></script>', "")
        const html = raw.replace(/<script src="\.\.\/\.\.\/(?:kit|__bridge)\/([^"]+)"><\/script>/g,
          (_: string, key: string) => '<script>' + window.rqScripts[key].replace(/<\/script/gi, '<\\/script') + '</script>')
        // Publishing an unchanged draft should not restart its iframe or lose its paint signal.
        setDoc(prev => ({ id, html, token, kind,
          navigation: prev?.id === id && prev.html === html ? prev.navigation : token }))
      } catch {
        if (live) setDoc({ id, token, navigation: token, kind: 'error', html: previewErrorHtml() })
      }
    } })
    return () => { live = false; cancel() }
  },[id,token,freeze,miniature,artboard])
  return doc?.id===id ? doc : undefined
}

const images=new Map<string,string>()
const pending=new Set<string>()
export function apiUrl(path:string) {
  if(images.has(path))return images.get(path)!
  const placeholder='#rq-'+encodeURIComponent(path)
  if(!pending.has(path)){
    pending.add(path)
    request(path).then(({raw})=>{
      images.set(path,raw)
      document.querySelectorAll('img').forEach(img=>{if(img.getAttribute('src')===placeholder)img.src=raw})
    }).catch(()=>{}).finally(()=>pending.delete(path))
  }
  return placeholder
}

