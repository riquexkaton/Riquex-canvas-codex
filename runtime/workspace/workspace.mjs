import {stat,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {readResetId} from '../reset.mjs'
import {begin} from '../frames/begin.mjs'
import {FrameTimings} from '../frames/timing.mjs'
import {saveFrame} from '../frames/save.mjs'
import {clearReviews,reviewFeedback,reviewPreview} from '../review/session.mjs'
import {inspectDraft} from '../verification/inspect.mjs'
import {ProbeCache} from '../verification/cache.mjs'
import {inline} from '../preview/document.mjs'
import {ThumbnailCache,thumbnailFor} from '../preview/thumbnails.mjs'
import {prepare} from '../kit.mjs'
import {contextFor} from '../context.mjs'
import {request} from '../transport/routes.mjs'
import {library} from '../transport/references.mjs'
import {json,replaceFile,valid} from './files.mjs'
import {changes} from './changes.mjs'

export class Workspace{
 timings=new FrameTimings()
 constructor(store,resetId,{root,refs,resources,appearance,canRun,resetCanvas}){
   this.root=root
   this.refs=refs
   this.appearance=appearance
   this.canRun=canRun
   this.resetCanvas=resetCanvas
   this.s=store
   this.resetId=resetId
   this.resources=resources
   this.backgroundFile=appearance.wallpaper
   this.contextFile=join(store.canvasDir,'selection.json')
   this.queue=Promise.resolve()
   this.focus=null
   this.revisions=new Map()
   this.intents=new Map()
   this.autoRequests=new Map()
   this.reviewResults=new Map()
   this.panelSeenAt=0
   this.focusVersion=0
 }
 async reinitialize(id){
   clearReviews(this)
   this.revisions.clear()
   this.intents.clear()
   this.autoRequests.clear()
   this.timings.clear()
   this.thumbnails.clear()
   this.probes=new ProbeCache()
   this.focus=null
   this.focusVersion=0
   await this.s.init()
   this.resetId=id
 }
 run(fn){
   try{this.canRun()}catch(error){return Promise.reject(error)}
   const result=this.queue.then(async()=>{
     // Another Codex process can be serving a different conversation.
     const id=await readResetId(this.root)
     if(id!==this.resetId)await this.reinitialize(id)
     return fn()
   })
   this.queue=result.catch(()=>{})
   return result
 }
 async frame(id){
   const p=await this.s.getPrototype(valid(id))
   if(!p)throw Error('Frame inexistente')
   return p
 }
 async html(id){
   await this.frame(id)
   return this.readHtmlFile(id)
 }
 // Callers that already validated the metadata can read the matching file
 // without loading prototype.json twice. Always validate the path itself.
 readHtmlFile(id){return readFile(this.s.prototypeHtmlPath(valid(id)),'utf8')}
 async screenshotData(shot){
   return (await readFile(shot.path)).toString('base64')
 }
 async recoveryFor(id){
   return JSON.parse(await readFile(join(this.s.prototypeDir(valid(id)),'recovery.json'),'utf8'))
 }
 writeRecovery(id,record){
   return replaceFile(join(this.s.prototypeDir(valid(id)),'recovery.json'),JSON.stringify(record))
 }
 async backgroundVersion(){
   try{return String((await stat(this.backgroundFile,{bigint:true})).mtimeNs)}
   catch(error){if(error.code==='ENOENT')return '';throw error}
 }
 async state(){
   return {resetId:this.resetId,backgroundVersion:await this.backgroundVersion(),prototypes:await this.s.listPrototypes(),comments:await this.s.listComments(),
     settings:await this.appearance.settingsFor(this.s),serverConversationId:'codex',agentapiAvailable:true,
     workspaceDir:this.s.workspaceDir,...await library(this.refs)}
 }
 async context(id,options){
   return contextFor(this,id,options,await json(this.contextFile),options?.ticket?reviewPreview(this,id,true):undefined)
 }
 begin(input){return begin(this,input)}
 render(html,id,requirements={},freeze=false){
   return prepare(html,id,requirements,freeze,this.resources.head(requirements))
 }
 thumbnails=new ThumbnailCache()
 thumbnail(id,fullPage=false){
   return thumbnailFor(this,id,fullPage)
 }
 probes=new ProbeCache()
 inspectDraft(html,p,options){return inspectDraft(this,html,p,options)}
 async exportDocument(html,p,rendered=this.render(html,p.id,p.requirements)){
   return inline(rendered.replace(/<script>window\.__RQ_PROTOTYPE_ID__[^\n]+\n<script src="[^"]*inspector-bridge.js"><\/script>/,""))
 }
 save(input,expected){
   return saveFrame(this,input,expected)
 }
 async panelState(){
   const state=await this.state()
   for(const p of state.prototypes){
     const feedback=reviewFeedback(this,p)
     if(feedback){
       const run=this.timings.display(p.id,feedback)
       p.review=run?{...feedback,run}:feedback
     }
   }
   return state
 }
 changes(previous,initial=false,catalog){return changes(this,previous,initial,catalog)}
 request(path,method,body){return request(this,path,method,body)}
}
