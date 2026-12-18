import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {catalog,mergeRequirements} from './kit.mjs'
import {presets} from './resources.mjs'
import {libraryDocs} from './context7.mjs'

export const versionOf=(html,p)=>createHash('sha256').update(JSON.stringify([html,p.requirements,p.width,p.height,p.interactive])).digest('hex')
function styleSummary(html){
 const css=(html.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi)||[]).join('')
 return [...new Set(css.match(/(?:--[\w-]+|font(?:-family|-size|-weight)?|border-radius|gap|background(?:-color)?|color|padding)\s*:\s*[^{};<>]{1,80}(?=[;}])/gi)||[])]
   .filter(rule=>!rule.includes('url(')).slice(0,28)
}
export function excerpt(html,match){
 if(!match)return {html}
 const snippets=[]
 let i=0
 while(snippets.length<4&&(i=html.indexOf(match,i))!==-1){
   const start=Math.max(0,i-400),end=i+match.length+400
   snippets.push({start,html:html.slice(start,end)})
   i+=match.length
 }
 return {snippets,more:html.indexOf(match,i)!==-1,characters:html.length,styles:styleSummary(html)}
}
export async function contextFor(w,id,{scope='frame',match,referenceIds=[],styleFrom,recovery=false,ticket}={},selection,draft){
 const {prototypes,comments,references,settings}=await w.state()
 const p=id?await w.frame(id):null
 if(ticket&&draft?.version!==ticket)throw Error('El ticket no corresponde al borrador activo')
 const html=draft?draft.html:p?await w.html(id):''
 const intent=w.intents.get(id)
 const wanted=new Set([...referenceIds,...(intent?.references||[])])
 const all=scope==='all'
 const related=key=>id?key===id:selection.selectedPrototypeIds?.includes(key)
 const result={reviewMode:settings.reviewMode,panelRecentlyActive:Date.now()-w.panelSeenAt<12000,
   prototypes:prototypes.filter(f=>!id||all||related(f.id)).map(f=>all||related(f.id)||f.generationStatus==='generating'?f:
     {id:f.id,title:f.title,viewport:f.viewport}),
   comments:comments.filter(c=>all?['in_progress','queued','resolved'].includes(c.status):
     related(c.prototypeId)&&['in_progress','queued'].includes(c.status))
     .map(({dispatchId,...comment})=>comment),selection,
   references:references.filter(r=>all||!id||wanted.has(r.id)).map(({id,title,desktopImagePath,sectionImagePaths})=>
     all||wanted.has(id)?{id,title,desktopImagePath,sectionImagePaths}:{id,title}),
   kit:{...catalog,onDemand:[...Object.keys(presets),'npm','fontsource'],libraryDocs},...(styleFrom?{styles:styleSummary(await w.html(styleFrom))}:{}),
   ...(p?{...(draft?{ticket}:{baseVersion:versionOf(html,p)}),requirements:draft?.requirements??mergeRequirements(p.requirements,intent?.requirements),
      ...(scope==='summary'?{styles:styleSummary(html)}:excerpt(html,match))}:{})}
 if(recovery&&id)result.recovery=JSON.parse(await readFile(join(w.s.prototypeDir(id),'recovery.json'),'utf8'))
 return result
}
