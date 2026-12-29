import {randomUUID} from 'node:crypto'
import {mergeRequirements} from '../dependencies/requirements.mjs'
import {frameSnapshot,matchesSnapshot,matchesVersion} from '../frames/version.mjs'
import {applyChanges} from '../frames/patches.mjs'
import {limits,pending,register} from './session.mjs'
import {audit} from './audit.mjs'
import {text} from './result.mjs'

export async function submit(w,input){
 const snapshot=await w.run(async()=>{
   if(input.id&&pending(w).has(input.id))throw Error('Usa riquex_review para concluir la revisión')
   if(!!input.patches===!!input.html)throw Error('Indica HTML completo o un lote de cambios')
   if(input.patches&&(!input.id||!input.baseVersion))throw Error('Se requieren id y baseVersion de riquex_context')
   if(input.html&&!input.html.trim())throw Error('HTML vacío')
   const p=input.id?await w.frame(input.id):undefined
   const base=p?await w.html(p.id):''
   if(!matchesVersion(p,base,input))throw Error('Versión obsoleta. Consulta riquex_context de nuevo.')
   const html=input.patches?applyChanges(base,input.patches):input.html
   return {p,base,html,frame:p&&frameSnapshot(w,p,base),resetId:w.resetId,requirements:mergeRequirements(p?.requirements,w.intents.get(input.id)?.requirements,input.requirements)}
 })
 // Keep the UI responsive and cancellation available during registry requests.
 const requirements=await w.resources.resolve(snapshot.requirements)
 const d=await w.run(async()=>{
   const {p,base,html}=snapshot
   if(snapshot.resetId!==w.resetId)throw Error('Riquex Canvas se ha restablecido.')
   if(p){
     if(pending(w).has(p.id)||!await matchesSnapshot(w,snapshot.frame))
       throw Error('Se canceló o cambió el frame mientras se preparaban los recursos')
   }
   const {reviewMode:mode}=await w.s.readSettings()
   const next={...input,html,requirements}
   delete next.patches
   if(mode==='off')return {saved:{...await w.save(next,{baseVersion:input.baseVersion}),quality:'off'}}
   const original=p||await w.begin({...input,action:'create',title:input.title||'Nuevo diseño'})
   const {id}=original
   const created=original.generationKind==='create'
   const region=created||input.viewport?undefined:input.region
   const frame=await w.s.updatePrototype(id,{generationStatus:'generating',generationLabel:'Revisando…',generationKind:created?'create':'edit'})
   const multiDevice=mode==='full'||(mode==='balanced'&&(requirements.responsive??/@media\s*[^{]*(?:width|orientation)|\b(?:sm|md|lg|xl):/i.test(html)))
   const draft={id,original,created,localEdit:!created&&!!input.patches&&!input.viewport&&input.interactive==null,
     frame:{...frame,requirements,interactive:input.interactive??frame.interactive},
     stats:{auditMs:0,images:0,changeChars:JSON.stringify(input).length},
     region,mode,multiDevice,compact:mode==='balanced',input:{...next,id},base:p?base:await w.html(id),
     left:limits[mode],pass:1,busy:true,ticket:randomUUID()}
   register(w,draft)
   return draft
 })
 return d.saved?{content:[text(d.saved)]}:audit(w,d,d.region)
}
