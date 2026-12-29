import {createHash} from 'node:crypto'
import {workspaceThumbnail} from '../adapters/browser.mjs'
import {inline,withPreview} from './document.mjs'

// This is only an eligibility check. Chromium still confirms the real layout,
// fonts, visible images and absence of network requests before taking a shot.
export function staticDocument(html,requirements={}){
 if(requirements?.packages?.length||requirements?.libraries?.length)return false
 return !/<(?:script|iframe|link|object|embed|video|audio|canvas|animate\w*|set|foreignObject)\b|<meta\s+[^>]*http-equiv|\son(?!click\b)\w+\s*=|@import\b|(?:animation|transition)(?:-[\w-]+)?\s*:|\b(?:srcset|data-lucide)\s*=/i.test(html)
}

export class ThumbnailCache {
 #entries=new Map()
 #bytes=0
 #maxEntries
 #maxBytes

 constructor({maxEntries=128,maxBytes=8*1024*1024}={}){
   this.#maxEntries=maxEntries
   this.#maxBytes=maxBytes
 }

 get size(){return this.#entries.size}
 get bytes(){return this.#bytes}

 #settle(key,entry,image){
   if(this.#entries.get(key)!==entry)return
   if(!image?.raw){this.#entries.delete(key);return}
   entry.controller=undefined
   entry.owners=undefined
   entry.bytes=Buffer.byteLength(image.raw)
   this.#bytes+=entry.bytes
   // Large images still go to their waiting readers. Avoid evicting the
   // entire working set for a single image that cannot fit in the cache.
   if(entry.bytes>this.#maxBytes){
     this.#entries.delete(key)
     this.#bytes-=entry.bytes
     return
   }
   for(const [oldest,value] of this.#entries){
     if(this.#entries.size<=this.#maxEntries&&this.#bytes<=this.#maxBytes)break
     if(value.controller)continue
     this.#entries.delete(oldest)
     this.#bytes-=value.bytes
   }
 }

 clear(){
   for(const entry of this.#entries.values())entry.controller?.abort()
   this.#entries.clear()
   this.#bytes=0
 }

 invalidate(id){
   // Other frames with the same HTML may be waiting on this very capture.
   for(const [key,entry] of this.#entries){
     if(!entry.owners?.delete(id)||entry.owners.size)continue
     this.#entries.delete(key)
     entry.controller.abort()
   }
 }

 async request(id,key,render){
   let entry=this.#entries.get(key)
   if(entry){
     this.#entries.delete(key)
     this.#entries.set(key,entry)
   }else{
     const controller=new AbortController()
     entry={controller,owners:new Map()}
     entry.result=Promise.resolve().then(async()=>{
       const image=await render(controller.signal)
       controller.signal.throwIfAborted()
       return image
     })
     this.#entries.set(key,entry)
     entry.result.then(image=>this.#settle(key,entry,image),()=>{
       if(this.#entries.get(key)===entry)this.#entries.delete(key)
     })
   }
   const owners=entry.owners
   const token=owners?.get(id)??Symbol()
   owners?.set(id,token)
   const image=await entry.result
   return owners&&owners.get(id)!==token?{raw:null}:image
 }
}

export async function thumbnailFor(w,id,fullPage=false,capture=workspaceThumbnail){
 const resetId=w.resetId
 const p=await w.frame(id)
 if(p.generationStatus!=='ready')return {raw:null}
 fullPage=fullPage&&p.interactive===false
 const html=await w.readHtmlFile(id)
 if(w.resetId!==resetId)return {raw:null}
 const identity=html.includes('__RQ_PROTOTYPE_ID__')?id:null
 const key=createHash('sha256').update(JSON.stringify([identity,p.width,p.height,p.requirements,fullPage]))
   .update(html).digest('hex')
 const image=await w.thumbnails.request(id,key,async signal=>{
   signal.throwIfAborted()
   const preview=await inline(w.render(html,id,p.requirements,true))
   signal.throwIfAborted()
   return withPreview(preview,url=>capture(url,p.width,p.height,fullPage,{
     signal,staticDocument:staticDocument(html,p.requirements)
   }))
 })
 if(w.resetId!==resetId||!image.raw)return {raw:null}
 const current=await w.s.getPrototype(id)
 if(!current||current.generationStatus!=='ready'||current.width!==p.width||current.height!==p.height||
    current.interactive!==p.interactive||JSON.stringify(current.requirements)!==JSON.stringify(p.requirements))return {raw:null}
 // Editing index.html outside the extension does not touch prototype.json.
 // Reject a late capture even if the new file has the same byte length.
 let latest
 try{latest=await w.readHtmlFile(id)}catch(error){
   if(error.code==='ENOENT')return {raw:null}
   throw error
 }
 return w.resetId===resetId&&latest===html?image:{raw:null}
}
