import {frameSnapshot,matchesSnapshot} from '../frames/version.mjs'

const sessions = new WeakMap()
export const limits = {economy:1,balanced:2,full:3}
export function pending(w){
 if(!sessions.has(w))sessions.set(w,new Map())
 return sessions.get(w)
}
export function reviewing(w){
 return [...pending(w).values()].some(d=>d.busy)
}
export function clearReviews(w){
 for(const draft of pending(w).values())interrupt(w,draft)
 sessions.delete(w)
 w.reviewResults.clear()
}
// Only the canvas preview follows the draft. Editing, export and rollback use the saved HTML.
export function reviewPreview(w,id,includeManual=false){
 const draft=sessions.get(w)?.get(id)
 return draft && !draft.measuring && (includeManual||!draft.manual) ? {html:draft.input.html,requirements:draft.input.requirements,version:draft.ticket} : undefined
}
// Only expose a category and dimensions from the latest pass to the UI.
// Selectors, page text, tickets and screenshot paths stay out of the assistant.
export function mainFinding(findings=[]){
 const visual=findings.filter(f=>f.category!=='console' && f.category!=='network')
 const item=visual.find(f=>f.severity==='error') ?? visual[0] ?? findings[0]
 if(!item)return
 return {category:item.category,viewport:item.viewport?.match(/\d{2,5}×\d{2,5}/)?.[0]}
}
export function reviewFeedback(w,p){
 const d=sessions.get(w)?.get(p.id)
 if(d && p.generationStatus==='generating'){
   const phase=d.busy ? (d.pass>1?'adjustment':'capture') : 'analysis'
   return {phase,pass:d.pass,incomplete:d.incomplete}
 }
 const last=w.reviewResults.get(p.id)
 if(last && last.updatedAt===p.updatedAt)return last.feedback
}

export function register(w,d){
 d.controller=new AbortController()
 d.snapshot=frameSnapshot(w,{...d.original,generationStatus:'generating'},d.base)
 pending(w).set(d.id,d)
 expire(w,d)
}

export async function check(w,d,{ticket=d.ticket,pass=d.pass}={}){
 if(pending(w).get(d.id)!==d||ticket!==d.ticket||pass!==d.pass||
   !await matchesSnapshot(w,d.snapshot,{strict:false}))
   throw Error('Revisión cancelada o reemplazada')
}

export function claim(d){
 d.busy=true
 return {draft:d,ticket:d.ticket,pass:d.pass}
}

// Only a matching holder can release the busy flag after an error.
export async function measured(w,claim,read,commit){
 const {draft}=claim
 try{
   const value=await read()
   draft.controller.signal.throwIfAborted()
   return await w.run(async()=>{
     await check(w,draft,claim)
     const result=await commit(value)
     draft.busy=false
     if(pending(w).get(draft.id)===draft)expire(w,draft)
     return result
   })
 }catch(error){
   if(draft.ticket===claim.ticket&&draft.pass===claim.pass)draft.busy=false
   draft.controller.signal.throwIfAborted()
   throw error
 }
}

// The controller belongs to this reservation, never to the shared browser.
function interrupt(w,d){
 clear(w,d)
 d.controller.abort(Error('Revisión cancelada o reemplazada'))
}
export function clear(w,d){
 clearTimeout(d.timer)
 if(pending(w).get(d.id)===d)pending(w).delete(d.id)
}
export function expire(w,d){
 clearTimeout(d.timer)
 d.timer=setTimeout(()=>w.run(async()=>{
   if(pending(w).get(d.id)!==d)return
   try { await check(w,d) } finally { interrupt(w,d) }
   await w.begin({action:'cancel',id:d.id})
 }).catch(()=>{}),600000)
 d.timer.unref()
}

export function discard(w,id){
 w.timings.drop(id)
 w.reviewResults.delete(id)
 const d=pending(w).get(id)
 if(d)interrupt(w,d)
}
