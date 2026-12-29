import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {posix} from 'node:path'
import {extract} from 'tar-stream'
import {build} from 'esbuild'

const registry='https://registry.npmjs.org/'
const allowed=new Set(['MIT','ISC','BSD-2-Clause','BSD-3-Clause','Apache-2.0','0BSD','Zlib','OFL-1.1','CC0-1.0'])
const MiB=1024*1024
export const sha256=data=>createHash('sha256').update(data).digest('hex')
const integrity=data=>'sha512-'+createHash('sha512').update(data).digest('base64')
async function download(url,max,request){
 if(!url.startsWith(registry))throw Error('Origen de dependencia no admitido')
 const response=await request(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(18000)})
 if(!response.ok)throw Error('Registro npm HTTP '+response.status)
 if(Number(response.headers.get('content-length'))>max){
   await response.body?.cancel()
   throw Error('Descarga demasiado grande')
 }
 const parts=[]
 let bytes=0
 for await(const part of response.body){
   bytes+=part.byteLength
   if(bytes>max)throw Error('Descarga demasiado grande')
   parts.push(part)
 }
 return Buffer.concat(parts)
}

export async function fetchArchive(name,version,request=fetch){
 const url=registry+name.replace('/','%2f')+'/'+(version||'latest')
 const meta=JSON.parse((await download(url,2*MiB,request)).toString())
 if(meta.name!==name||!(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/).test(meta.version)||version&&version!==meta.version)
   throw Error('Nombre o versión npm inesperada')
 if(meta.deprecated)throw Error('Versión retirada por el autor. Elige otra versión.')
 if(!allowed.has(meta.license))throw Error('Licencia no contemplada en el catálogo de distribución automática')
 const expected=registry+name+'/-/'+name.split('/').at(-1)+'-'+meta.version+'.tgz'
 if(meta.dist?.tarball!==expected||!/^sha512-[\w+/]{86}==$/.test(meta.dist.integrity))
   throw Error('La dirección o la integridad SHA-512 del paquete no es válida')
 const bytes=await download(expected,16*MiB,request)
 if(integrity(bytes)!==meta.dist.integrity)throw Error('Integridad SHA-512 incorrecta')
 return {bytes,version:meta.version,integrity:meta.dist.integrity}
}

// Never extract a package onto disk or import its modules into the Node process.
export async function unpack({bytes,version,integrity:pin},name){
 if(integrity(bytes)!==pin)throw Error('Integridad del archivo local incorrecta')
 const data=gunzipSync(bytes,{maxOutputLength:72*MiB})
 const tar=extract()
 const files=new Map()
 const collect=(async()=>{
   for await(const stream of tar){
     const h=stream.header
     if(h.type==='directory'){stream.resume();continue}
     const path=h.name.slice('package/'.length)
     if(h.type!=='file'||!h.name.startsWith('package/')||/[\\\0:]/.test(path)||
       path.startsWith('/')||posix.normalize(path)!==path||path.split('/').includes('..')||
       files.has(path)||files.size>=12000||h.size>20*MiB)throw Error('Entrada de paquete no válida o demasiado grande')
     const chunks=[]
     for await(const chunk of stream)chunks.push(chunk)
     files.set(path,Buffer.concat(chunks))
   }
 })()
 tar.end(data)
 await collect
 const manifest=JSON.parse(files.get('package.json')?.toString()||'{}')
 if(manifest.name!==name||manifest.version!==version||!allowed.has(manifest.license))
   throw Error('El manifiesto no coincide o su licencia no está admitida')
 const notices=[...files].filter(([path])=>/^(?:licen[cs]e|notice|ofl)(?:\.(?:md|txt))?$/i.test(path))
   .map(([,data])=>data.toString()).join('\n')
 if(!notices.trim()||notices.length>160000)throw Error('Falta un aviso de licencia distribuible en el paquete')
 const notice='/*! '+name+' '+version+' · '+manifest.license+'\n'+notices.replaceAll('*/','* /')+'\n*/\n'
 return {manifest,files,notice}
}

function browserExport(exports){
 if(typeof exports==='string')return exports
 if(!exports||typeof exports!=='object')return
 for(const key of ['.','browser','import','default','require']){
   const value=browserExport(exports[key])
   if(value)return value
 }
}
export async function browserBundle({manifest,files,notice},spec){
 const entry=spec.entry||[manifest.browser,browserExport(manifest.exports),manifest.module,manifest.main,'index.js']
   .find(v=>typeof v==='string'&&files.has(v.replace(/^\.\//,'')))
 if(!entry)throw Error('No hay una entrada de navegador autónoma. Indica entry.')
 const css=spec.styles||[]
 if(css.some(path=>!path.endsWith('.css')||!files.has(path)))throw Error('Hoja de estilo ausente en el paquete')
 const source=css.map(path=>'import '+JSON.stringify('./'+path)).join(';\n')+
   '\nexport * from '+JSON.stringify('./'+entry.replace(/^\.\//,''))+
   ';\nimport * as ns from '+JSON.stringify('./'+entry.replace(/^\.\//,''))+
   ';\nglobalThis['+JSON.stringify(spec.global)+']=ns["default"]??ns'
 // Resolve only relative paths in this verified in-memory archive. No host node_modules.
 const plugin={name:'riquex-browser',setup(b){
   b.onResolve({filter:/.*/},args=>{
     if(args.kind==='url-token'&&/^data:(?:image|font)\//.test(args.path))return {path:args.path,external:true}
     if(!/^\.{1,2}\//.test(args.path)&&args.kind!=='url-token'&&args.kind!=='import-rule')
       throw Error('Dependencia externa '+args.path.slice(0,95)+'. Usa una distribución autónoma.')
     const path=posix.join(posix.dirname(args.importer),args.path.replace(/[?#].*$/,''))
     const file=['','.js','.mjs','.cjs','.json','/index.js'].map(ext=>path+ext).find(f=>files.has(f))
     if(!file)throw Error('Recurso interno ausente o no admitido '+path.slice(0,90))
     return {path:file,namespace:'archive'}
   })
   b.onLoad({filter:/.*/,namespace:'archive'},({path})=>{
     const ext=posix.extname(path)
     const loader=ext==='.css'?'css':ext==='.json'?'json':/\.(?:woff2?|png|jpe?g|gif|svg|webp)$/.test(ext)?'dataurl':'js'
     return {contents:files.get(path),loader}
   })
 }}
 let output
 try{
   output=await build({stdin:{contents:source,sourcefile:'entry.js',loader:'js'},plugins:[plugin],
     logLevel:'silent',bundle:true,platform:'browser',format:'iife',target:'es2020',minify:true,write:false,
     treeShaking:true,legalComments:'inline',outdir:'out',tsconfigRaw:{}})
 }catch(e){throw Error(e.errors?.[0]?.text||'El módulo no se puede empaquetar para navegador')}
 const js=output.outputFiles.find(f=>f.path.endsWith('.js'))?.text
 const styles=output.outputFiles.find(f=>f.path.endsWith('.css'))?.text||''
 if(!js||output.warnings.some(w=>['unsupported-require-call','unsupported-dynamic-import','ignored-dynamic-import'].includes(w.id)))
   throw Error('El módulo requiere carga dinámica no compatible')
 return {js:notice+js,css:styles}
}

// Fontsource 6 ships face descriptions in the variant stylesheet instead of
// metadata.json and unicode.json. Only extract descriptors. Never embed its CSS
// or resolve a URL outside the verified in-memory archive.
function fontMetadata(files,spec,style,weight,variable){
 if(files.has('metadata.json'))return {
   ...JSON.parse(files.get('metadata.json').toString()),
   ranges:JSON.parse(files.get('unicode.json')?.toString()||'{}')
 }
 const variant=variable?'wght':String(weight)
 const sheet=variant+(style==='italic'?'-italic':'')+'.css'
 const css=files.get(sheet)?.toString()
 if(!css)throw Error('Variante no disponible: '+sheet)
 const id=spec.family.toLowerCase().replace(/ +/g,'-')
 const ranges=Object.create(null)
 let axis
 for(const [,body] of css.matchAll(/@font-face\s*\{([^{}]+)\}/gi)){
   const attrs=Object.fromEntries([...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)].map(([,k,v])=>[k,v.trim()]))
   const family=attrs['font-family']?.replace(/^(['"])(.*)\1$/,'$2').toLowerCase()
   if(family!==spec.family.toLowerCase()&&!(variable&&family===spec.family.toLowerCase()+' variable'))
     throw Error('La familia tipográfica no coincide')
   if(attrs['font-style']!==style)continue
   if(variable){
     const parts=attrs['font-weight']?.match(/^(\d+)\s+(\d+)$/)
     if(!parts||+parts[1]<1||+parts[2]>1000||+parts[1]>+parts[2]||
       axis&&(axis.min!==+parts[1]||axis.max!==+parts[2]))throw Error('Intervalo variable no válido')
     axis={min:+parts[1],max:+parts[2]}
   }else if(attrs['font-weight']!==variant)continue
   const file=attrs.src?.match(/^url\(\s*['"]?\.\/files\/([a-z0-9-]+)\.woff2['"]?\s*\)/i)?.[1]
   const suffix='-'+variant+'-'+style
   if(!file?.startsWith(id+'-')||!file.endsWith(suffix))continue
   const subset=file.slice(id.length+1,-suffix.length)
   const range=attrs['unicode-range']
   if(!/^[a-z][a-z0-9-]*$/.test(subset)||range&&!/^[-\w+?, ]+$/.test(range))throw Error('Subconjunto de fuente inválido')
   ranges[subset]=range
 }
 return {family:spec.family,id,styles:[style],weights:[weight],variable:{wght:axis},subsets:Object.keys(ranges),ranges}
}

export function fontBundle({files,notice},spec){
 const style=spec.style||'normal',weight=spec.weight||400
 const variable=spec.source==='variable'
 const meta=fontMetadata(files,spec,style,weight,variable)
 if(meta.family?.toLowerCase()!==spec.family.toLowerCase())throw Error('La familia tipográfica no coincide')
 const axis=meta.variable?.wght
 if(!meta.styles?.includes(style)||(variable?(!axis||weight<Number(axis.min)||weight>Number(axis.max)):!meta.weights?.includes(weight)))
   throw Error('Variante no disponible. Pesos '+(meta.weights||[]).join(', ')+' · '+(meta.styles||[]).join(', '))
 const subsets=spec.subsets||['latin','latin-ext'].filter(v=>meta.subsets?.includes(v))
 if(!subsets.length)throw Error('Especifica subconjuntos de la fuente, por ejemplo '+(meta.defSubset||meta.subsets?.[0]||'latin'))
 const rules=subsets.map(subset=>{
   if(!meta.subsets?.includes(subset))throw Error('Subconjunto no disponible: '+subset)
   const file='files/'+meta.id+'-'+subset+'-'+(variable?'wght':weight)+'-'+style+'.woff2'
   const bytes=files.get(file)
   if(!bytes||bytes.toString('ascii',0,4)!=='wOF2'||bytes.length>2*MiB)throw Error('WOFF2 no disponible para '+subset)
   const range=meta.ranges[subset]
   const unicode=typeof range==='string'&&/^[-\w+?, ]+$/.test(range)?'unicode-range:'+range+';':''
   return '@font-face{font-family:"'+spec.family+'";font-weight:'+(variable?Number(axis.min)+' '+Number(axis.max):weight)+
     ';font-style:'+style+';font-display:swap;'+unicode+'src:url(data:font/woff2;base64,'+bytes.toString('base64')+') format("woff2")}'
 })
 return {js:'',css:notice+rules.join('\n')}
}
