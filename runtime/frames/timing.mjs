import {randomUUID} from 'node:crypto'

// Opt-in, process-local timestamps. Never persist the document, text or a
// conversation ID. Acknowledgements are bound to one frame and review pass.
export class FrameTimings{
 #runs=new Map()
 constructor(enabled=process.env.RIQUEX_FRAME_METRICS==='1',now=Date.now){
   this.enabled=enabled
   this.now=now
 }
 clear(){this.#runs.clear()}
 drop(id){this.#runs.delete(id)}
 start(id,submittedAt){
   if(!this.enabled)return
   const now=this.now()
   const panel=Number.isSafeInteger(submittedAt)&&submittedAt<=now&&submittedAt>=now-60000
   this.drop(id)
   this.#runs.set(id,{origin:panel?submittedAt:now,run:randomUUID(),from:panel?'panel':'reservation',pass:0})
   if(this.#runs.size>64)this.drop(this.#runs.keys().next().value)
 }
 audit(id,pass){
   const entry=this.#runs.get(id)
   if(!entry||entry.publishedMs!=null)return
   entry.draftMs??=this.now()-entry.origin
   entry.pass=pass
 }
 publish(id,quality){
   const entry=this.#runs.get(id)
   if(!entry||entry.publishedMs!=null)return
   entry.publishedMs=this.now()-entry.origin
   entry.quality=quality
   if(quality==='checked')entry.checkedMs=entry.publishedMs
 }
 display(id,feedback){
   const entry=this.#runs.get(id)
   if(entry&&entry.firstVisibleMs==null&&entry.pass===feedback.pass&&
     feedback.phase===(entry.publishedMs==null?'analysis':'finished'))return entry.run
 }
 painted(id,{run,pass,phase},feedback){
   if(!run||!feedback||pass!==feedback.pass||phase!==feedback.phase||this.display(id,feedback)!==run)return false
   const entry=this.#runs.get(id)
   entry.firstVisibleMs=this.now()-entry.origin
   entry.visiblePass=pass
   return true
 }
 read(id){
   const entry=this.#runs.get(id)
   if(!entry)return null
   const {origin,...values}=entry
   return values
 }
}
