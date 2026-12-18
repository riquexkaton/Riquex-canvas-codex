import {randomUUID} from 'node:crypto'
import {lstat,mkdir,readdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function readResetId(root){
 try{return await readFile(join(root,'reset-id'),'utf8')}
 catch(error){if(error.code==='ENOENT')return '';throw error}
}

// RIQUEX_CODEX_DATA can be a custom location. Never remove the root, follow
// directory links or accept paths from a frame, reference or client request.
async function targets(root){
 const list=[]
 const directories={
   threads:/^[a-f0-9]{64}$/,
   references:/^(items|_staging|index\.json|config\.json)$/,
   dependencies:/^[a-f0-9]{64}\.(bundle|version|sri|tgz)(\.[a-f0-9-]+\.tmp)?$/,
   exports:/^[a-z0-9-]+-\d{13}\.html$/
 }
 if((await lstat(root)).isSymbolicLink())throw Error('La carpeta de Riquex es un enlace.')
 for(const item of await readdir(root,{withFileTypes:true})){
   if(/^(appearance\.json|background\.webp)(\.[a-f0-9-]+\.tmp)?$/.test(item.name)){
     if(!item.isFile())throw Error('Archivo de apariencia no válido.')
     list.push(join(root,item.name))
   }
   if(!Object.hasOwn(directories,item.name))continue
   if(!item.isDirectory())throw Error('Carpeta de Riquex no válida: '+item.name)
   const folder=join(root,item.name)
   for(const entry of await readdir(folder,{withFileTypes:true})){
     if(!directories[item.name].test(entry.name))continue
     if(entry.isSymbolicLink())throw Error('Hay enlaces en '+item.name+'. Revisa la carpeta antes de restablecer.')
     if(entry.isDirectory() && item.name!=='threads' && item.name!=='references')continue
     list.push(join(folder,entry.name))
   }
 }
 return list
}

export async function resetStorage(root){
 const files=await targets(root)
 const previous=await readResetId(root)
 const cleanup={recursive:true,force:true,maxRetries:3}
 // Retry a committed reset whose temporary files were still locked on Windows.
 if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(previous)){
   await rm(join(root,'.reset-'+previous),cleanup)
 }
 const id=randomUUID()
 const staging=join(root,'.reset-'+id)
 await mkdir(staging)
 const moved=[]
 try{
   for(const file of files){
     const dest=join(staging,String(moved.length))
     await rename(file,dest)
     moved.push([file,dest])
   }
   // Publish the generation only after all the old data has been detached.
   const marker=join(staging,'reset-id')
   await writeFile(marker,id)
   await rename(marker,join(root,'reset-id'))
 }catch(error){
   for(const [file,dest] of moved.reverse())await rename(dest,file)
   await rm(staging,{recursive:true,force:true})
   throw error
 }
 const cleanupPending=await rm(staging,cleanup).then(()=>false,()=>true)
 return {resetId:id,cleanupPending}
}
