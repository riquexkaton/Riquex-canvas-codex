import {createHash} from 'node:crypto'

// Only opaque data already in this version or attached to this request can
// be restored. A handle is never a path, a network request or a global key.
const embedded=/data:(?:image|font|audio|video)\/[\w.+-]+;base64,[A-Za-z0-9+/]{512,}={0,2}/gi
// Match malformed handles too. A truncated URL must not leak into saved HTML.
const handle=/rq-media:[\w-]*/gi
const limit=64*1024*1024

export function mediaId(data){
 return 'rq-media:'+createHash('sha256').update(data).digest('hex').slice(0,24)
}

export function compactMedia(html){
 return html.replace(embedded,mediaId)
}

export function expandMedia(input,base,attachments){
 const strings=input.patches?.flatMap(p=>[p.before,p.after])??[input.html]
 if(!strings.some(s=>s&&/rq-media:/i.test(s)))return input
 const assets=new Map(attachments)
 for(const [data] of base.matchAll(embedded))assets.set(mediaId(data),data)
 let remaining=limit
 const expand=str=>str.replace(handle,key=>{
   const data=assets.get(key)
   if(!data)throw Error('Recurso desconocido. Consulta el contexto de la versión activa.')
   if((remaining-=data.length)<0)throw Error('Demasiados recursos en una sola edición')
   return data
 })
 return input.patches?{...input,patches:input.patches.map(p=>({before:expand(p.before),after:expand(p.after)}))}:
   {...input,html:expand(input.html)}
}
