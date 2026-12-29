import {stat} from 'node:fs/promises'
import {reviewPreview} from '../review/session.mjs'
import {hash,json} from './files.mjs'

export async function changes(w,previous,initial=false,catalog){
 const state=await w.panelState()
 // Compare with the requesting panel's snapshot. Reading never consumes a change.
 const prior=w.revisions.get(previous)
 const stamps=Object.create(null),reload=[]
 for(let i=0;i<state.prototypes.length;i+=8){
   const batch=state.prototypes.slice(i,i+8)
   const info=await Promise.all(batch.map(p=>stat(w.s.prototypeHtmlPath(p.id),{bigint:true})))
   // Keep insertion order deterministic for the revision hash.
   for(const [index,p] of batch.entries()){
     const stamp=reviewPreview(w,p.id)?.version ?? String(info[index].mtimeNs)+'/'+info[index].size
     stamps[p.id]=stamp
     if(!initial && (!prior || (p.id in prior.stamps && prior.stamps[p.id]!==stamp)))reload.push(p.id)
   }
 }
 const revision=hash(JSON.stringify([state,stamps,w.focusVersion]))
 if(!initial&&catalog!=='full'&&revision===previous&&prior)return {revision,data:{}}
 // Only retain a digest per reader revision. A new, expired or pre-reset reader
 // gets a full state, even if it asked to reuse the catalog.
 const referenceHash=hash(JSON.stringify(state.references??[]))
 w.revisions.set(revision,{stamps,focusVersion:w.focusVersion,referenceHash})
 if(w.revisions.size>32)w.revisions.delete(w.revisions.keys().next().value)
 const focus=prior?.focusVersion!==w.focusVersion && w.focus in stamps ? w.focus : null
 const data={state,reload,focus,...(initial?{selection:await json(w.contextFile)}:{})}
 if(!initial&&catalog==='reuse'&&prior?.referenceHash===referenceHash&&state.references?.length){
   const {references,...rest}=state
   data.state=rest
   data.referencesFrom=previous
 }
 return {revision,data}
}
