import * as schema from '../adapters/shared.mjs'
import {readFile} from 'node:fs/promises'
import {join,extname} from 'node:path'
import {withPreview,inline} from '../preview/document.mjs'
import {valid} from '../workspace/files.mjs'
import {data,send} from './result.mjs'

export async function library(refs){
 return {references:await refs.listReferences(),...await refs.readConfig(),curatingReferenceIds:[],rootDir:refs.rootDir}
}

export async function references(w,{id,op,filename,method,body:b}){
 const {refs}=w
 if(!id)return data(await library(refs))
 valid(id)
 if(id==='config')return data(await refs.updateConfig(schema.ReferencesConfigSchema.parse(b)))
 if(id==='curate')return send('Curar referencias',b,{curatingReferenceIds:[]})
 if(id==='extract')return data({ok:true,extraction:await refs.extractFromUrl(schema.ExtractUrlInputSchema.parse(b))})
 if(id==='staging'||op==='section-image'||op==='image'){
   if(filename&&!/^[\w-]+\.(jpg|jpeg|png|webp|gif)$/i.test(filename))throw Error('Imagen inválida')
   const file=id==='staging'?join(refs.stagingDir,valid(op),filename):op==='section-image'?join(refs.itemsDir,id,'sections',filename):(await refs.getReference(id))?.desktopImagePath
   return {raw:'data:image/'+extname(file).slice(1).replace('jpg','jpeg')+';base64,'+(await readFile(file)).toString('base64')}
 }
 let reference
 if(method==='DELETE')return data({ok:await refs.deleteReference(id)})
 if(id==='upload')reference=await refs.saveFromUpload(schema.UploadReferenceInputSchema.parse(b))
 else if(id==='save')reference=await refs.saveFromExtraction(schema.SaveReferenceInputSchema.parse(b))
 else if(id==='save-full-page')reference=await refs.saveFullPageFromExtraction(schema.SaveFullPageReferenceInputSchema.parse(b))
 else if(id==='from-prototype'){
   const proto=await w.frame(op),html=await w.html(op)
   reference=await withPreview(await inline(w.render(html,op,proto.requirements)),previewUrl=>refs.saveFromPrototype({proto,html,previewUrl,title:b.title,category:b.category,tone:b.tone}))
 }else reference=await refs.updateReference(id,schema.UpdateReferenceInputSchema.parse(b))
 return data({ok:true,reference})
}
