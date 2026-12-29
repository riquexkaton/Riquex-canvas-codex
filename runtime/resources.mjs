import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {mkdir,readFile,readdir,rename,stat,unlink,writeFile} from 'node:fs/promises'
import {readFileSync} from 'node:fs'
import {fetchArchive,unpack,sha256,browserBundle,fontBundle} from './registry.mjs'
import {FrameRequirementsSchema} from '../packages/shared/dist/index.js'

const MiB=1024*1024
const maxFrame=8*MiB
export const presets={
 three:{version:'0.187.0',global:'THREE'},
 swiper:{version:'14.5.0',global:'Swiper',entry:'swiper-bundle.mjs',styles:['swiper-bundle.css']},
 animejs:{version:'5.1.0',global:'anime'},
 'lottie-web':{version:'5.13.0',global:'lottie',entry:'build/player/lottie_light.min.js'},
 'matter-js':{version:'0.20.0',global:'Matter'}
}
const reserved=new Set(['__proto__','prototype','constructor','eval','Function','globalThis','window','document',
 'location','parent','top','self','frames','gsap','ScrollTrigger','Lenis','rqLenis','Chart','lucide','tailwind'])
const native=new Set(['gsap','lenis','chart.js','lucide','tailwindcss'])
export const downloadable=f=>f.source==='fontsource'||f.source==='variable'
function descriptor(item){
 if(item.family){
   if(!/^[a-z0-9][a-z0-9 -]*$/i.test(item.family))throw Error('Usa el nombre público de la familia de Fontsource')
   const slug=item.family.toLowerCase().replace(/[ ]+/g,'-')
   const name=(item.source==='variable'?'@fontsource-variable/':'@fontsource/')+slug
   return {name,version:item.version,family:item.family,style:item.style||'normal',
     weight:item.source==='variable'?undefined:item.weight||400,subsets:item.subsets}
 }
 return {name:item.name,version:item.version,global:item.global,entry:item.entry,styles:item.styles}
}
function normalize(req){
 const globals=new Set(),names=new Set()
 for(const item of req.packages||[]){
   if(native.has(item.name))throw Error(item.name+' está incluido en el kit local')
   const preset=Object.hasOwn(presets,item.name)?presets[item.name]:{}
   Object.assign(item,{...preset,...item})
   item.global??=item.name.split('/').at(-1).replace(/[.-]+(\w)/g,(_,c)=>c.toUpperCase())
   if(!/^[A-Za-z_$][\w$]{0,63}$/.test(item.global))throw Error('Especifica un nombre global JS válido')
   if(!item.global||reserved.has(item.global)||item.global.startsWith('__rq'))throw Error('Indica un nombre global válido para '+item.name)
   if(globals.has(item.global)||names.has(item.name))throw Error('Paquete o variable global duplicada')
   globals.add(item.global)
   names.add(item.name)
 }
 return req
}
function dynamic(req){
 return [...(req.packages||[]),...(req.fonts||[]).filter(downloadable)]
}
function validateWeight(spec,asset){
 if(spec.source!=='variable'||!spec.weight)return
 const weights=asset.css.match(/font-weight:(\d+) (\d+);/)
 if(!weights||spec.weight<Number(weights[1])||spec.weight>Number(weights[2]))throw Error('Peso fuera del intervalo variable')
}
function key(spec){
 return sha256(JSON.stringify(descriptor(spec)))
}
function decode(text,spec){
 const record=JSON.parse(text)
 const digest=sha256(JSON.stringify(record.payload))
 if(digest!==record.digest||spec.digest&&digest!==spec.digest||record.payload.key!==key(spec))
   throw Error('Integridad del recurso local incorrecta')
 return {...record.payload,digest}
}
async function optionalFile(path){
 try{return await readFile(path,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
}

// Only an explicit requirements operation may go online. Rendering, opening and
// exporting use the exact same immutable local resources, including after restart.
export class ResourceStore {
 constructor(dir,{request=fetch,limit=256*MiB}={}){
   this.dir=dir
   this.request=request
   this.limit=limit
   this.queue=Promise.resolve()
 }
 async resolve(input){
   const req=normalize(FrameRequirementsSchema.parse(input))
   if(!dynamic(req).length)return req
   const run=this.queue.then(()=>this.pin(req))
   this.queue=run.catch(()=>{})
   return run
 }
 async put(name,bytes){
   const target=join(this.dir,name)
   const size=Buffer.byteLength(bytes)
   const entries=await readdir(this.dir,{withFileTypes:true})
   let total=size
   const archives=[]
   for(const file of entries){
     if(file.name===name||!file.isFile())continue
     const path=join(this.dir,file.name)
     const info=await stat(path).catch(()=>null)
     if(!info)continue
     total+=info.size
     if(/^[a-f0-9]{64}\.tgz$/.test(file.name))archives.push({path,...info})
   }
   // Evict source archives only. Never invalidate a saved frame to make space.
   for(const old of archives.sort((a,b)=>a.mtimeMs-b.mtimeMs)){
     if(total<=this.limit)break
     await unlink(old.path).catch(e=>{if(e.code!=='ENOENT')throw e})
     total-=old.size
   }
   if(total>this.limit)throw Error('Límite de caché alcanzado. Se conservan los recursos de los frames.')
   const tmp=target+'.'+randomUUID()+'.tmp'
   await writeFile(tmp,bytes,{flag:'wx'})
   try{await rename(tmp,target)}finally{await unlink(tmp).catch(()=>{})}
 }
 async archive(name,version){
   const id=sha256(name+'@'+version)
   const manifest=await optionalFile(join(this.dir,id+'.sri'))
   if(manifest){
     const bytes=await readFile(join(this.dir,id+'.tgz')).catch(e=>{if(e.code!=='ENOENT')throw e})
     if(bytes)return {bytes,version,integrity:manifest}
   }
   const fresh=await fetchArchive(name,version,this.request)
   if(manifest&&fresh.integrity!==manifest)throw Error('Cambió la integridad de una versión ya conocida')
   const fixed=sha256(name+'@'+fresh.version)
   const prior=await optionalFile(join(this.dir,fixed+'.sri'))
   if(prior&&prior!==fresh.integrity)throw Error('La versión fijada no coincide con el registro')
   await this.put(fixed+'.sri',fresh.integrity)
   await this.put(fixed+'.tgz',fresh.bytes)
   return fresh
 }
 async pin(req){
   await mkdir(this.dir,{recursive:true})
   let bytes=0
   // Keep only the most recently expanded archive. Font variants commonly share it.
   let loaded
   const seen=new Set()
   for(const spec of dynamic(req)){
     const {name}=descriptor(spec)
     const alias=sha256(name)+'.version'
     try{
       if(!spec.version){
         const version=await optionalFile(join(this.dir,alias))
         if(version&&/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))spec.version=version
       }
       const cached=spec.version&&await optionalFile(join(this.dir,key(spec)+'.bundle'))
       let asset
       if(cached)asset=decode(cached,spec)
       else{
         let pkg=loaded?.id===name+'@'+spec.version?loaded.pkg:null
         if(!pkg){
           const archive=await this.archive(name,spec.version)
           spec.version=archive.version
           pkg=await unpack(archive,name)
           loaded={id:name+'@'+spec.version,pkg}
         }
         const output=spec.family?fontBundle(pkg,spec):await browserBundle(pkg,spec)
         const payload={key:key(spec),...output}
         const digest=sha256(JSON.stringify(payload))
         if(spec.digest&&spec.digest!==digest)throw Error('El paquete cambió respecto a la copia fijada')
         const data=JSON.stringify({payload,digest})
         if(Buffer.byteLength(data)>maxFrame)throw Error('Recurso mayor de 8 MiB')
         await this.put(payload.key+'.bundle',data)
         if(!await optionalFile(join(this.dir,alias)))await this.put(alias,spec.version)
         asset={...payload,digest}
       }
       validateWeight(spec,asset)
       spec.digest=asset.digest
       if(!seen.has(asset.digest))bytes+=Buffer.byteLength(asset.js)+Buffer.byteLength(asset.css)
       seen.add(asset.digest)
       if(bytes>maxFrame)throw Error('Los recursos adicionales superan 8 MiB por frame')
     }catch(e){
       throw Error(name+': '+(e.cause?.code||e.message)+'. No se ha publicado el cambio.')
     }
   }
   return req
 }
 // A review can add a resolved dependency without replacing unrelated resources,
 // discarding user checks, or contacting a registry on the basis of page content.
 amend(base={},changes){
   const req=structuredClone(base)
   for(const pkg of changes.packages||[]){
     const list=req.packages??=[]
     const i=list.findIndex(p=>p.name===pkg.name)
     if(i<0)list.push(pkg)
     else list[i]={...pkg,expect:pkg.expect??list[i].expect}
   }
   for(const font of changes.fonts||[]){
     const list=req.fonts??=[]
     const i=list.findIndex(f=>f.family.toLowerCase()===font.family.toLowerCase()&&
       (f.weight??400)===(font.weight??400)&&(f.style??'normal')===(font.style??'normal')&&
       (!font.selector||!f.selector||f.selector===font.selector))
     if(i<0)list.push(font)
     else list[i]={...font,selector:font.selector??list[i].selector,weight:font.weight??list[i].weight,style:font.style??list[i].style}
   }
   const normalized=normalize(FrameRequirementsSchema.parse(req))
   this.head(normalized)
   return normalized
 }
 head(req){
   let html='',bytes=0
   const seen=new Set()
   for(const spec of dynamic(req)){
     if(!spec.digest||!spec.version)throw Error('Recurso sin fijar. Resuelve los requisitos antes de renderizar.')
     const file=join(this.dir,key(spec)+'.bundle')
     let asset
     try{asset=decode(readFileSync(file,'utf8'),spec)}
     catch{throw Error('Recurso ausente o dañado: '+descriptor(spec).name+'@'+spec.version)}
     validateWeight(spec,asset)
     if(seen.has(spec.digest))continue
     seen.add(spec.digest)
     bytes+=Buffer.byteLength(asset.js)+Buffer.byteLength(asset.css)
     if(bytes>maxFrame)throw Error('Los recursos adicionales superan 8 MiB por frame')
     if(asset.css)html+='<style data-rq-package>'+asset.css.replace(/<\/style/gi,'<\\/style')+'</style>'
     if(asset.js)html+='<script data-rq-package>'+asset.js.replace(/<\/script/gi,'<\\/script')+'</script>'
   }
   return html
 }
}
