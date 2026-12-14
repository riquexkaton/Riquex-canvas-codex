import {useEffect,useState} from 'react'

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
async function request(path:string,method='GET',body:any={}){
  const response=await window.riquex.request(path.split('?')[0],method,body)
  if(response.error) throw new Error(response.error)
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
  const [doc,setDoc]=useState<{id:string,html:string}>()
  useEffect(()=>{
    let live=true
    if(!id){setDoc(undefined);return}
    request('preview/'+id,'GET',{freeze}).then(({raw})=>{
      if(!live)return
      // Miniatures must not send selection or geometry events to the editor.
      if(miniature) raw=raw.replace('<script src="../../__bridge/inspector-bridge.js"></script>', "")
      setDoc({id,html:raw.replace(/<script src="\.\.\/\.\.\/(?:kit|__bridge)\/([^"]+)"><\/script>/g,
        (_:string,key:string)=>'<script>'+window.rqScripts[key].replace(/<\/script/gi,'<\\/script')+'</script>')})
    }).catch(()=>{if(live)setDoc({id,html:'<p>No se pudo cargar el frame.</p>'})})
    return ()=>{live=false}
  },[id,token,freeze,miniature])
  return doc?.id===id ? doc?.html : undefined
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

