import {catalog} from './dependencies/catalog.mjs'
import {mergeRequirements} from './dependencies/requirements.mjs'
import {presets} from './dependencies/resources.mjs'
import {libraryDocs} from './dependencies/documentation.mjs'

import {versionOf} from './frames/version.mjs'
import {compactMedia} from './frames/media.mjs'
export {versionOf} from './frames/version.mjs'
function styleSummary(html){
 const css=(html.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi)||[]).join('')
 return [...new Set(css.match(/(?:--[\w-]+|font(?:-family|-size|-weight)?|border-radius|gap|background(?:-color)?|color|padding)\s*:\s*[^{};<>]{1,80}(?=[;}])/gi)||[])]
   .filter(rule=>!rule.includes('url(')).slice(0,28)
}
export function excerpt(html,match,{includeStyles=true}={}){
 if(!match)return {html}
 const terms=Array.isArray(match)?[...new Set(match)]:[match]
 const ranges=[],missing=[]
 for(const term of terms){
   if(!term)throw Error('Se requiere un literal de búsqueda')
   const first=html.indexOf(term)
   if(first===-1){missing.push(term);continue}
   const radius=terms.length>1?250:400
   const add=i=>{
     ranges.push({start:Math.max(0,i-radius),end:Math.min(html.length,i+term.length+radius)})
   }
   add(first)
   // Batched edits often name a class used in CSS, markup and a handler.
   // Keep both ends within the same two-window budget per literal.
   if(terms.length>1){
     const last=html.lastIndexOf(term)
     if(last!==first)add(last)
   }else{
     let i=first
     for(let n=1;n<4&&(i=html.indexOf(term,i+term.length))!==-1;n++)add(i)
   }
 }
 const merged=[]
 for(const range of ranges.sort((a,b)=>a.start-b.start)){
   const last=merged.at(-1)
   if(last&&last.end>=range.start)last.end=Math.max(last.end,range.end)
   else merged.push(range)
 }
 // Other literals can cover every intervening hit. Only request another
 // lookup when an occurrence is actually missing from the merged excerpts.
 const more=terms.some(term=>{
   let i=html.indexOf(term)
   for(const {start,end} of merged){
     if(i===-1)return false
     if(i<start)return true
     if(i+term.length<=end)i=html.indexOf(term,end-term.length+1)
   }
   return i!==-1
 })
 const snippets=merged.map(({start,end})=>({start,html:html.slice(start,end)}))
 return {snippets,more,characters:html.length,...(includeStyles?{styles:styleSummary(html)}:{}),...(missing.length?{missing}:{})}
}
export async function contextFor(w,id,{scope,match,referenceIds=[],styleFrom,recovery=false,ticket}={},selection,draft){
 const {prototypes,comments,references,settings}=await w.state()
 const p=id?await w.frame(id):null
 if(ticket&&draft?.version!==ticket)throw Error('El ticket no corresponde al borrador activo')
 const html=draft?draft.html:p?await w.html(id):''
 const intent=w.intents.get(id)
 const all=scope==='all'
 const directMode=!draft&&(intent?.directMode??settings.directMode)
 const saving=!directMode&&!!settings.saveTokens&&!all
 const lean=(saving||directMode)&&!all
 const focused=lean&&p&&match&&!scope
 const requirements=p&&(draft?.requirements??mergeRequirements(p.requirements,intent?.requirements))
 const external=requirements?.packages?.length||requirements?.fonts?.some(f=>!catalog.fonts.includes(f.family))
 const wanted=new Set([...referenceIds,...(intent?.references||[]),
   ...(lean?selection.pinnedReferenceIds??[]:[])])
 const compact=lean&&scope!=='frame'&&scope!=='summary'?compactMedia(html):html
 const related=key=>id?key===id:selection.selectedPrototypeIds?.includes(key)
 const result={...(directMode?{directMode:true,reviewMode:'off'}:{reviewMode:settings.reviewMode}),panelRecentlyActive:Date.now()-w.panelSeenAt<12000,
   prototypes:prototypes.filter(f=>!id||all||related(f.id)).map(f=>lean?
     {id:f.id,title:f.title,viewport:f.viewport,interactive:f.interactive,generationStatus:f.generationStatus,generationKind:f.generationKind}:
     all||related(f.id)||f.generationStatus==='generating'?f:
     {id:f.id,title:f.title,viewport:f.viewport}),
   comments:comments.filter(c=>all?['in_progress','queued','resolved'].includes(c.status):
     related(c.prototypeId)&&['in_progress','queued'].includes(c.status))
     .map(({dispatchId,...comment})=>comment),selection,
   references:references.filter(r=>all||!id||wanted.has(r.id)).map(({id,title,desktopImagePath,sectionImagePaths})=>
     all||wanted.has(id)?{id,title,desktopImagePath,sectionImagePaths}:{id,title}),
   kit:directMode&&!all?catalog:{...catalog,onDemand:[...Object.keys(presets),'npm','fontsource'],...(!focused||external?{libraryDocs}:{})},
   ...(p?{...(draft?{ticket}:{baseVersion:versionOf(html,p)}),requirements,
      ...(scope==='summary'?{styles:styleSummary(html)}:excerpt(compact,match,{includeStyles:!focused&&!styleFrom}))}:{}),
   ...(styleFrom?{styles:styleSummary(await w.html(styleFrom))}:{})}
 if(saving){
   result.saveTokens=true
   result.guidance=focused?
     (draft?'Corrige con patch y el ticket vigente.':'Agrupa los patches con baseVersion. Se heredan los requisitos omitidos. Actualiza completas las listas afectadas.') :
     'Agrupa recursos y cambios. Máximo 6 interactions, cada una debe cambiar el resultado observado. Para comprobar un mínimo, aumenta y luego reduce. Para cerrar usa Escape, selector del control y expect del diálogo con visible=false. Revisa capturas y evidencia en Player y HTML antes de finish.'
 }
 if(lean){
   if(!id&&result.prototypes.length>8){
     const important=result.prototypes.filter(p=>related(p.id)||p.generationStatus==='generating')
     const others=result.prototypes.filter(p=>!important.includes(p))
     result.prototypes=[...important,...others.slice(0,8)]
     if(others.length>8)result.moreFrames=others.length-8
   }
   if(result.references.length>5){
     const pinned=result.references.filter(r=>wanted.has(r.id))
     const rest=result.references.filter(r=>!pinned.includes(r))
     result.references=[...pinned,...rest.slice(0,5)]
     if(rest.length>5)result.moreReferences=rest.length-5
   }
   if(compact!==html||intent?.attachments?.size){
     result.media='Conserva los identificadores rq-media en html y patches. Se restauran al guardar. scope=frame devuelve el original.'
     if(intent?.attachments?.size)result.attachedMedia=[...intent.attachments.keys()]
   }
 }
 if(recovery&&id)result.recovery=await w.recoveryFor(id)
 return result
}
