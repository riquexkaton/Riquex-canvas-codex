import * as schema from '../adapters/shared.mjs'
import {readFile,rm} from 'node:fs/promises'
import {replaceFile} from '../workspace/files.mjs'
import {data} from './result.mjs'

export async function background(w,{method,body:b}){
 const file=w.backgroundFile
 if(method==='GET'){
   const version=await w.backgroundVersion()
   return data({version,image:version?'data:image/webp;base64,'+await readFile(file,'base64'):''})
 }
 if(method==='DELETE'){await rm(file,{force:true});return data({version:''})}
 const image=b.image
 if(method!=='POST'||typeof image!=='string'||image.length>3000000||!image.startsWith('data:image/webp;base64,'))throw Error('Fondo inválido')
 const bytes=Buffer.from(image.slice(23),'base64')
 if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Formato inválido')
 await replaceFile(file,bytes)
 return data({version:await w.backgroundVersion()})
}

export async function settings(w,{method,body:b}){
 const {s,appearance:{settingsFor}}=w
 if(method==='GET')return data(await settingsFor(s))
 // Partial schemas can still apply defaults. Only persist explicitly supplied fields.
 const parsed=schema.CanvasSettingsSchema.partial().parse(b)
 const patch=Object.fromEntries(Object.entries(parsed).filter(([key])=>Object.hasOwn(b,key)))
 return data(await settingsFor(s,patch))
}
