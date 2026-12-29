// End-to-end, opt-in MCP benchmark. No production frames, AI calls or registry.
import {mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve,dirname} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {createHash} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {serverCommand} from './server-command.mjs'
import {defects as seeded,controls as healthy,prompts} from './engine-fixtures.mjs'
import * as validation from './engine-validation.mjs'

const args=process.argv.slice(2)
const defects=[...seeded,...validation.defects],controls=[...healthy,...validation.controls]
const option=key=>args.includes(key)?args[args.indexOf(key)+1]:undefined
const manifest=option('--briefs')
const briefs=[]
const documents=new Map()
if(manifest){
 for(const item of JSON.parse(await readFile(manifest,'utf8'))){
   const path=resolve(dirname(manifest),item.file)
   const html=await readFile(path,'utf8')
   const {id,requirements={},viewport='desktop',category}=item
   if(!/^[a-z0-9_-]+$/i.test(id)||briefs.some(b=>b.id===id)||requirements.packages?.length||
      requirements.fonts?.some(f=>f.source&&f.source!=='local'))throw Error('Usa identificadores únicos y recursos locales')
   briefs.push({id,html,requirements,viewport,category})
   // Group the required sizes without changing the historical input digest.
   // Seeded defect scenarios use the same CLI but are not complete briefs.
   if(!category){
     if(!documents.has(path))documents.set(path,[])
     documents.get(path).push(id)
   }
 }
}
const matrix=createHash('sha256').update(JSON.stringify(manifest?briefs:[prompts,defects,controls])).digest('hex')
const root=await mkdtemp(join(tmpdir(),'rq-engine-audit-'))
const file=option('--binary')
const cmd=file?serverCommand('aot',resolve(file)):serverCommand(args.includes('--aot')?'aot':'node')
const env={...process.env,...cmd.env,RIQUEX_CODEX_DATA:root}
delete env.CONTEXT7_API_KEY
const client=new Client({name:'rq-engine-audit',version:'1'})
const onlyPlan=!!manifest||args.includes('--proposals')
const mode=manifest?'briefs':onlyPlan?'proposals':'replay'
const rows=[]
const selected=id=>!option('--only')||option('--only').split(',').includes(id)
const callFor=threadId=>async(name,params)=>{
 const r=await client.callTool({name,arguments:params,_meta:{threadId}})
 if(r.isError)throw Error(r.content[0].text)
 return r.structuredContent??JSON.parse(r.content[0].text)
}
async function generation([id,prompt,wanted]){
 const call=callFor('intent-'+id)
 const {data}=await call('riquex_ui',{path:'api/prompt',method:'POST',body:{prompt,intentMode:'create',viewport:'mobile',interactive:false}})
 const frame=data.prototype
 try{
   const ctx=await call('riquex_context',{id:frame.id})
   const r=ctx.requirements??{}
   const got=[...(r.libraries||[]),...(r.fonts||[]).map(f=>f.family),...(r.packages||[]).map(p=>p.name),...(r.responsive?['responsive']:[])]
   return {kind:'intent',id,wanted,got,ok:isDeepStrictEqual([...got].sort(),[...wanted].sort())&&frame.viewport==='mobile'&&frame.interactive===false}
 }finally{await call('riquex_begin',{action:'cancel',id:frame.id})}
}

async function evaluate(c){
 const call=callFor('frame-'+c.id)
 const {id}=await call('riquex_begin',{action:'create',title:'Ensayo '+c.id,requirements:c.requirements,viewport:c.viewport})
 let state=await call('riquex_frame',{id,html:c.html})
 const first=state
 const diagnosis=first.findings.filter(f=>f[1]===c.category&&(!c.signal||f.slice(2,4).join(' ').includes(c.signal)))
 const detected=diagnosis.length>0
 const kind=manifest?'brief':c.category?'defect':'control'
 const proposed=!!first.suggestedPatch
 let expected=c.html,applied=false,final,patchError
 try{
   if(onlyPlan?proposed:detected){
     const edits=onlyPlan?first.suggestedPatch?.patches:[{before:c.before,after:c.after}]
     if(edits?.length){
       expected=[...edits].sort((a,b)=>c.html.indexOf(b.before)-c.html.indexOf(a.before))
         .reduce((html,{before,after})=>html.replace(before,()=>after),c.html)
       state=await call('riquex_review',{id,ticket:state.ticket,action:'patch',patches:edits})
       applied=true
     }
   }
 }catch(e){patchError=e.message}
 finally{final=await call('riquex_review',{id,ticket:state.ticket,action:'finish'})}
 const stored=await call('riquex_context',{id})
 const persisted=stored.html===expected&&stored.prototypes.some(p=>p.id===id&&p.generationStatus==='ready')
 const clean=final.quality==='checked'&&!final.pending&&!state.incomplete&&state.evidence?.length>0&&persisted
 return {kind,id:c.id,...(c.category?{category:c.category,detected,proposed,applied}:{}),
   initial:first.total,initialIncomplete:first.incomplete,pending:final.pending,quality:final.quality,
   verified:final.verification?.verified,delta:state.delta,persisted,patchError,
   ...(manifest?{proposed,applied,scope:first.scope,targets:first.suggestedPatch?.targets,
     initiallyClean:!first.total&&!first.incomplete&&!!first.evidence?.length}:{}),
   ok:!!(clean&&(c.category?detected&&applied&&!state.delta?.new:!first.total||manifest&&applied&&!state.delta?.new)),
   issues:first.findings.map(f=>[f[1],f[2],f[3]]),remaining:applied?state.findings:undefined}
}
async function run(id,kind,fn){
 if(!selected(id))return
 let row
 try{row=await fn()}catch(e){row={id,kind,ok:false,error:e.message}}
 rows.push(row)
 console.log(row.ok?'OK':'--',id,row.error||row.patchError||row.quality||row.got?.join(' '),row.initial??'',row.pending??'')
}
try{
 await client.connect(new StdioClientTransport({...cmd,env,cwd:root}))
 if(!onlyPlan)for(const spec of prompts)await run(spec[0],'intent',()=>generation(spec))
 for(const c of manifest?briefs:[...defects,...(onlyPlan?[]:controls)])await run(c.id,manifest?'brief':c.category?'defect':'control',()=>evaluate(c))
}finally{await client.close()}
const summary={}
for(const kind of ['intent','defect','control','brief']){
 const cases=rows.filter(r=>r.kind===kind)
 if(!cases.length)continue
 const count=key=>cases.filter(r=>r[key]).length
 summary[kind]={cases:cases.length,success:count('ok'),errors:count('error')+count('patchError'),
   ...(kind==='defect'?{detected:count('detected'),proposed:count('proposed'),patched:count('applied')}:{}),
   ...(kind==='brief'?{cleanOnArrival:count('initiallyClean'),proposed:count('proposed'),patched:count('applied'),
     repaired:cases.filter(r=>r.initial>0&&r.applied&&r.ok).length}:{})}
}
if(summary.brief&&documents.size){
 const results=new Map(rows.map(row=>[row.id,row]))
 const groups=[...documents.values()].filter(ids=>ids.some(id=>results.has(id)))
 summary.brief.documents={
   cases:groups.length,
   success:groups.filter(ids=>ids.every(id=>results.get(id)?.ok)).length,
   partialSelection:groups.filter(ids=>ids.some(id=>!results.has(id))).length
 }
}
console.log(JSON.stringify(summary))
if(option('--out'))await writeFile(option('--out'),JSON.stringify({matrix,mode,summary,rows},null,2)+'\n')
if(option('--compare')){
 const other=JSON.parse(await readFile(option('--compare'),'utf8'))
 const key=r=>r.kind+'/'+r.id
 if(other.matrix!==matrix||other.mode!==mode||!isDeepStrictEqual(other.rows.map(key),rows.map(key)))throw Error('Las matrices no coinciden')
 const changes=rows.filter((r,i)=>r.ok!==other.rows[i].ok)
 console.log('Mejoras',changes.filter(r=>r.ok).map(key),'Regresiones',changes.filter(r=>!r.ok).map(key))
 const lost=rows.filter((r,i)=>other.rows[i].detected&&!r.detected)
 if(lost.length)console.error('Fallos que dejaron de detectarse',lost.map(key))
 if(lost.length||changes.some(r=>!r.ok))process.exitCode=1
}
if(rows.some(r=>r.error||r.patchError)||!rows.length)process.exitCode=1
