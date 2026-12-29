import {stat,readdir,copyFile} from 'node:fs/promises'
import {join} from 'node:path'
import {CanvasSettingsSchema} from '../adapters/shared.mjs'
import {json,replaceFile} from './files.mjs'

// One serialized stream of changes for all conversations. Other settings
// are owned by each CanvasStore and never copied between threads.
export function createAppearance(root){
 const appearanceFile=join(root,'appearance.json')
 const wallpaper=join(root,'background.webp')
 const appearanceSchema=CanvasSettingsSchema.pick({accentHue:true,accentIntensity:true,translucentUI:true})
 let appearanceReady
 let appearanceWrites=Promise.resolve()
 async function migrateAppearance(){
  // A saved profile also records that a removed wallpaper must stay removed.
  if(await stat(appearanceFile).catch(()=>null))return
  const defaults=appearanceSchema.parse({})
  let latest=0,appearance=defaults,background
  const threads=join(root,'threads')
  for(const key of await readdir(threads)){
    if(!/^[a-f0-9]{64}$/.test(key))continue
    const dir=join(threads,key,'.canvas')
    const file=join(dir,'settings.json'),image=join(dir,'background.webp')
    const settings=await stat(file).catch(()=>null),photo=await stat(image).catch(()=>null)
    const modified=Math.max(settings?.mtimeMs||0,photo?.mtimeMs||0)
    if(modified<=latest)continue
    const result=appearanceSchema.safeParse(await json(file).catch(()=>null))
    if(!result.success||(!photo&&JSON.stringify(result.data)===JSON.stringify(defaults)))continue
    latest=modified
    appearance=result.data
    background=photo&&image
  }
  if(background)await copyFile(background,wallpaper)
  await replaceFile(appearanceFile,JSON.stringify(appearance))
 }
 async function settingsFor(store,patch={}){
  const local={},shared={}
  for(const [key,value] of Object.entries(patch)){
    if(Object.hasOwn(appearanceSchema.shape,key))shared[key]=value
    else local[key]=value
  }
  if(Object.keys(shared).length){
    const save=appearanceWrites.then(async()=>{
      const next=appearanceSchema.parse({...await json(appearanceFile),...shared})
      await replaceFile(appearanceFile,JSON.stringify(next))
    })
    appearanceWrites=save.catch(()=>{})
    await save
  }
  const settings=Object.keys(local).length?await store.updateSettings(local):await store.readSettings()
  return {...settings,...appearanceSchema.parse(await json(appearanceFile))}
 }
 return {
   wallpaper,settingsFor,
   ready:()=>appearanceReady??=migrateAppearance(),
   reset:()=>appearanceReady=migrateAppearance(),
   flush:()=>appearanceWrites
 }
}
