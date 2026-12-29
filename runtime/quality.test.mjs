import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {applyChanges,compactFindings,review,submit} from './review.mjs'
import {prepare,dependencies,requirementsFromPrompt} from './kit.mjs'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'riquex-quality-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const page=(body,css='')=>'<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}'+css+'</style></head><body>'+body+'</body></html>'
test('La muestra de hallazgos conserva otras causas y no altera el listado completo',()=>{
 const images=Array.from({length:12},(_,i)=>({category:'integration',message:'Player · #slide-'+i+' · Imagen rota'}))
 const scroll={category:'integration',message:'HTML · Lenis · Sin recorrido'}
 const crop={category:'clipping',message:'Texto recortado'}
 const all=[...images,scroll,crop]
 const sample=compactFindings(all)
 assert.equal(sample.length,8)
 assert.deepEqual(sample.slice(0,3),[images[0],crop,scroll])
 assert.deepEqual(all,[...images,scroll,crop])
 assert.deepEqual(compactFindings([images[0],scroll,crop]),[images[0],scroll,crop])
})
const result=r=>JSON.parse(r.content[0].text)
const finish=(w,{id,ticket})=>review(w,{id,ticket,action:'finish'}).then(result)
const patch=(w,{id,ticket},before,after)=>review(w,{id,ticket,action:'patch',patches:[{before,after}]}).then(result)
async function inspect(name,html,requirements={},options={}){
 const w=await workspace(name)
 const p=await w.save({html,requirements})
 return w.inspectDraft(html,p,{multiDevice:false,automatic:{budget:0,width:1024},...options})
}

// Context, prompt and style reuse
test('01 · Los prompts normales no ejecutan Impeccable',async()=>{
 const w=await workspace('routing')
 const normal=await w.request('api/prompt','POST',{prompt:'Mejora el diseño',intentMode:'auto'})
 assert.doesNotMatch(normal.message,/impeccable/i)
 const explicit=await w.request('api/impeccable/run','POST',{command:'polish'})
 assert.match(explicit.message,/explícita de Impeccable/)
 const policy=await readFile(new URL('../market/plugins/riquex-canvas/skills/impeccable/agents/openai.yaml',import.meta.url),'utf8')
 assert.match(policy,/allow_implicit_invocation: false/)
})
test('02 · Requisitos de una reserva sobreviven a guardar, editar y duplicar',async()=>{
 const w=await workspace('intent')
 await w.s.updateSettings({reviewMode:'off'})
 const r=await w.request('api/prompt','POST',{prompt:'GSAP, Lenis y Manrope responsive',intentMode:'create'})
 const {id}=r.data.prototype
 const html=page('<h1>Uno</h1>')
 await submit(w,{id,html})
 const {requirements,baseVersion}=await w.context(id)
 assert.deepEqual(requirements,{libraries:['gsap','lenis'],responsive:true,fonts:[{family:'Manrope'}]})
 await submit(w,{id,baseVersion,patches:[{before:'Uno',after:'Dos'}]})
 const copy=await w.s.duplicatePrototype(id)
 assert.deepEqual(copy.requirements,requirements)
 await submit(w,{id,html,requirements:{libraries:[]}})
 assert.deepEqual((await w.frame(id)).requirements.libraries,[])
})
test('03 · Solo se comunican los fragmentos solicitados y comentarios del frame',async()=>{
 const w=await workspace('match')
 const {id}=await w.save({html:page('A'.repeat(15000)+'<p>Meta</p>')})
 const other=await w.save({html:'B'})
 const note=await w.request('api/comments','POST',{body:'Privado',prototypeId:other.id,x:1,y:1,anchorType:'artboard'})
 assert.deepEqual((await w.context(id,{scope:'all'})).comments,[])
 await w.request('api/comments/'+note.data.comment.id+'/dispatch','POST')
 const ctx=await w.context(id,{match:'Meta'})
 assert.equal(ctx.html,undefined)
 assert.equal(ctx.comments.length,0)
 assert.equal(ctx.prototypes.length,1)
 assert.ok(ctx.snippets[0].html.includes('<p>Meta</p>'))
 assert.ok(JSON.stringify(ctx).length<3000)
 assert.equal((await w.context(id,{scope:'all'})).comments.length,1)
})
test('04 · Reutiliza estilos de un frame relacionado sin reenviar su HTML',async()=>{
 const w=await workspace('style')
 const {id}=await w.save({html:page('Privado',':root{--ink:#123456}')})
 const ctx=await w.context(null,{styleFrom:id})
 assert.ok(ctx.styles.includes('--ink:#123456'))
 assert.ok(!JSON.stringify(ctx).includes('Privado'))
})
test('05 · Respeta exclusiones y familias entrecomilladas',()=>{
 assert.deepEqual(requirementsFromPrompt('Sin GSAP, fuente "Mi familia"'),{fonts:[{family:'Mi familia'}]})
})
test('06 · Texto del prototipo no activa proveedores de movimiento',()=>{
 assert.deepEqual(dependencies('<p>GSAP, Lenis, ScrollTrigger</p>').libraries,[])
 assert.doesNotMatch(prepare('<h1>A</h1>','a'),/data-rq-kit/)
})

// Patch integrity
test('07 · Parches únicos sin efectos en cascada',()=>{
 assert.equal(applyChanges('abc',[{before:'a',after:'b'},{before:'b',after:'$&'}]),'b$&c')
})
test('08 · Parches ambiguos, parciales o solapados se rechazan',()=>{
 assert.throws(()=>applyChanges('abab',[{before:'a',after:'x'}]))
 assert.throws(()=>applyChanges('abc',[{before:'ab',after:'x'},{before:'bc',after:'y'}]))
 assert.throws(()=>applyChanges('a',[{before:'a',after:''}]))
})
test('09 · Una versión antigua nunca modifica el frame',async()=>{
 const w=await workspace('stale')
 const {id}=await w.save({html:'abc'})
 const {baseVersion}=await w.context(id)
 await w.save({id,html:'abcd'})
 await assert.rejects(submit(w,{id,baseVersion,patches:[{before:'a',after:'z'}]}),/obsoleta/)
 assert.equal(await w.html(id),'abcd')
})
test('10 · Una edición ordinaria entra en revisión sin publicar el borrador',async()=>{
 const w=await workspace('localized')
 const {id}=await w.save({html:page('<p>Uno</p>')})
 const {baseVersion}=await w.context(id)
 w.inspectDraft=async()=>({findings:[],screenshots:[{path:import.meta.filename}]})
 const data=result(await submit(w,{id,baseVersion,patches:[{before:'Uno',after:'Dos'}]}))
 assert.match(await w.html(id),/Uno/)
 const draft=await w.context(id,{match:'Dos',ticket:data.ticket})
 assert.equal(draft.baseVersion,undefined)
 assert.match(draft.snippets[0].html,/Dos/)
 assert.equal((await finish(w,data)).quality,'checked')
 await assert.rejects(w.context(id,{ticket:data.ticket}),/ticket/)
 assert.match(await w.html(id),/Dos/)
})
test('11 · No resuelve comentarios de otro frame',async()=>{
 const w=await workspace('comment-scope')
 const {id}=await w.save({html:'A'})
 const note=(await w.request('api/comments','POST',{body:'Prueba',prototypeId:id,x:1,y:1,anchorType:'artboard'})).data.comment
 await w.save({html:'B',commentIds:[note.id]})
 assert.notEqual((await w.s.getComment(note.id)).status,'resolved')
})
test('12 · Conserva el original y un borrador recuperable ante un error crítico nuevo',async()=>{
 const w=await workspace('rollback')
 const {id}=await w.save({html:'Antes'})
 w.inspectDraft=async html=>({screenshots:[{path:import.meta.filename}],findings:html==='Antes'?[]:[{category:'overflow',message:'overflow',severity:'error'}]})
 const r=result(await submit(w,{id,html:'Después'}))
 assert.equal((await finish(w,r)).quality,'restored')
 assert.equal(await w.html(id),'Antes')
 assert.equal((await w.context(id,{recovery:true})).recovery.html,'Después')
})

// Review coverage
const overflow=page('<main>Prueba</main>','@media(max-width:500px){main{width:650px}}')
test('13 · Revisión manual conserva móvil hasta la corrección definitiva',async()=>{
 const w=await workspace('manual-width')
 const {id}=await w.save({html:overflow})
 const original=await w.request('api/prototypes/'+id+'/visual-review','POST',{mode:'fix',multiDevice:true})
 const first=JSON.parse(original.message.split('\n')[1])
 const second=await patch(w,first,'650px','550px')
 assert.ok(second.findings.some(f=>f[1]==='overflow'))
 assert.ok(second.delta.persistent)
 assert.match(second.evidence[0][0],/390×820/)
 const last=await patch(w,second,'550px','100%')
 assert.equal(last.total,0)
 assert.ok(last.delta.resolved)
 assert.equal((await finish(w,last)).quality,'checked')
})
test('14 · El modo equilibrado incluye la comprobación adaptable',async()=>{
 const w=await workspace('balanced-width')
 const r=result(await submit(w,{html:overflow}))
 assert.ok(r.findings.some(f=>f[1]==='overflow'))
 assert.ok(r.scope.length>=3)
 await finish(w,r)
})
test('15 · Último cambio visual conserva evidencia y no admite un tercer parche',async()=>{
 const w=await workspace('limits-test')
 const first=result(await submit(w,{html:page('Uno')}))
 const second=await patch(w,first,'Uno','Dos')
 const third=await patch(w,second,'Dos','Tres')
 assert.equal(third.evidence.length,1)
 await assert.rejects(patch(w,third,'Tres','Otro'),/límite/)
 await finish(w,third)
})
test('16 · Económico distingue DOM sin imagen después de un parche',async()=>{
 const w=await workspace('eco')
 await w.s.updateSettings({reviewMode:'economy'})
 const first=result(await submit(w,{html:page('Uno')}))
 const second=await patch(w,first,'Uno','Dos')
 assert.equal(second.evidence.length,0)
 assert.equal((await finish(w,second)).quality,'incomplete')
})
test('17 · Captura fallida no se declara verificada',async()=>{
 const w=await workspace('capture-failed')
 w.inspectDraft=async()=>{throw Error('sin navegador')}
 const r=result(await submit(w,{html:'Fallo'}))
 assert.equal((await finish(w,r)).quality,'incomplete')
})
test('18 · El recorte de una página larga conserva resolución',async()=>{
 const html=page('<main>Hero</main><footer>Final</footer>','main{height:6000px}')
 const w=await workspace('long')
 const first=result(await submit(w,{html}))
 assert.equal(first.evidence[0][2],1800)
 const look=region=>review(w,{action:'inspect',region,id:first.id,ticket:first.ticket})
 await assert.rejects(look('#missing'),/zona visible/)
 const b=await look('footer')
 assert.equal(result(b).ticket,first.ticket)
 assert.equal(b.content[1].mimeType,'image/webp')
 await assert.rejects(look('footer'),/presupuesto/)
 const saved=await finish(w,first)
 assert.equal(saved.passes,1)
 assert.equal(saved.metrics.images,2)
})

// Local integrations and functional checks
const motion=page('<h1>Título</h1><div id="bar"></div><script>rqLenis();gsap.from("h1",{opacity:0,duration:1});gsap.to("#bar",{x:300,scrollTrigger:{scrub:true,start:0,end:700}})</script>',
 'body{min-height:2600px;font:500 24px Manrope,serif}h1{margin:0}#bar{width:50px;height:40px}')
test('19 · GSAP, Lenis, ScrollTrigger y Manrope en reproductor y exportación',async()=>{
 const a=await inspect('integrated',motion,{libraries:['gsap','ScrollTrigger','lenis'],motionTarget:'h1',fonts:[{family:'Manrope',selector:'h1',weight:500}]})
 assert.deepEqual(a.findings,[])
 for(const mode of ['Player','HTML'])for(const name of ['GSAP','Lenis','ScrollTrigger','Manrope 500'])assert.ok(a.checks.includes(mode+' '+name))
 assert.ok(a.checks.includes('Lienzo Vista estática'))
})
test('20 · La sola carga de bibliotecas no acredita funcionamiento',async()=>{
 const a=await inspect('missing',page('<h1>Título</h1>'),{libraries:['gsap','lenis','ScrollTrigger']})
 for(const name of ['GSAP','Lenis','ScrollTrigger'])assert.ok(a.findings.some(f=>f.message.includes(name)))
})
test('21 · Rechaza la sustitución silenciosa de fuente',async()=>{
 const a=await inspect('font-missing',page('<p>Ñandú 42</p>',"p{font-family:'Ficticia817',serif}"),{fonts:[{family:'Ficticia817'}]})
 assert.ok(a.findings.some(f=>f.message.includes('sustituido')))
})
test('22 · Detecta el peso tipográfico equivocado',async()=>{
 const a=await inspect('font-weight',page('<p>Texto</p>','p{font-family:Inter;font-weight:400}'),{fonts:[{family:'Inter',selector:'p',weight:800}]})
 assert.ok(a.findings.some(f=>f.category==='integration'))
})
test('23 · La entrada CSS retardada finaliza antes de congelar el lienzo',async()=>{
 const a=await inspect('entry',page('<h1>Visible</h1>','@keyframes enter{from{opacity:0}to{opacity:1}}h1{animation:enter 150ms 600ms both}'))
 assert.ok(a.checks.includes('Lienzo Vista estática'))
})
test('24 · Dos vías de descarga entregan el mismo documento portátil',async()=>{
 const w=await workspace('portable')
 const {id}=await w.save({html:motion})
 const {data}=await w.request('api/prototypes/'+id+'/export','POST')
 const html=await readFile(join(data.folderName,data.fileName),'utf8')
 assert.equal(html,(await w.request('api/prototypes/'+id+'/portable')).raw)
 assert.doesNotMatch(html,/__RQ_PROTOTYPE_ID__|\.\.\/\.\.\/kit\//)
 assert.match(html,/data:font\/woff2;base64/)
 assert.match(html,/GSAP 3.13.0/)
})

const button=page('<button onclick="document.querySelector(\'aside\').hidden=false">Abrir</button><aside hidden>Panel</aside>')
for(const [n,action,expect] of [[25,'click','aside'],[26,'focus','button:focus'],[27,'hover','button:hover'],[28,'Enter','aside']]){
 test(n+' · Control '+action+' responde en las dos vistas',async()=>{
   const a=await inspect('action-'+n,button,{interactions:[{action,selector:'button',expect,visible:true}]})
   assert.deepEqual(a.findings,[])
   assert.equal(a.checks.length,2)
 })
}
test('29 · Control sin efecto no supera la prueba',async()=>{
 const a=await inspect('no-action',page('<button>Abrir</button>'),{interactions:[{action:'click',selector:'button',expect:'aside',visible:true}]})
 assert.equal(a.findings.filter(f=>f.category==='integration').length,2)
})
test('30 · Detecta una nueva regresión en otro tamaño tras corregir',async()=>{
 const w=await workspace('new-regression')
 const a=result(await submit(w,{html:overflow}))
 const b=await patch(w,a,'@media(max-width:500px){main{width:650px}}','@media(min-width:1000px){main{width:1650px}}')
 assert.ok(b.delta.new)
 assert.ok(b.delta.resolved)
 assert.equal((await finish(w,b)).quality,'pending')
})
test('31 · Inspeccionar el recorte móvil deja evidencia para comprobar el arreglo',async()=>{
 const w=await workspace('inspect-repair')
 const first=result(await submit(w,{html:overflow}))
 const inspect=target=>review(w,{action:'inspect',region:'main',id:first.id,ticket:first.ticket,target})
 await assert.rejects(inspect('999×999'),/scope/)
 assert.match(result(await inspect('390×820')).view,/390×820/)
 const second=await patch(w,first,'650px','100%')
 assert.ok(second.delta.resolved)
 assert.match(second.evidence[0][0],/390×820/)
 assert.equal((await finish(w,second)).quality,'checked')
})
test('32 · Una regresión en el último pase conserva la corrección ya comprobada',async()=>{
 const w=await workspace('best-pass')
 const {id}=await w.save({html:page('<main>Inicio</main>','main{width:1700px}')})
 const response=await w.request('api/prototypes/'+id+'/visual-review','POST',{mode:'fix'})
 const first=JSON.parse(response.message.split('\n')[1])
 assert.match((await w.context(id,{ticket:first.ticket})).html,/1700px/)
 const clean=await patch(w,first,'1700px','100%')
 assert.equal(clean.total,0)
 const broken=await patch(w,clean,'Inicio','Inicio<script>throw Error("Fallo")</script>')
 const published=await finish(w,broken)
 assert.equal(published.quality,'restored')
 assert.equal(published.publishedPass,2)
 assert.equal(published.pending,0)
 assert.ok(published.metrics.corrections.resolved>0)
 assert.equal(published.metrics.corrections.introduced,0)
 const ctx=await w.context(id,{recovery:true})
 assert.match(ctx.html,/width:100%/)
 assert.doesNotMatch(ctx.html,/Fallo/)
 assert.match(ctx.recovery.html,/Fallo/)
 assert.equal(ctx.recovery.baseVersion,ctx.baseVersion)
 assert.equal((await w.panelState()).prototypes.find(p=>p.id===id).review.finding,undefined)
})
test('33 · Un fallo en HTML no oculta una regresión de Player en el mismo selector',async()=>{
 const w=await workspace('distinct-documents')
 const original=page('<p>Original</p>')
 const {id}=await w.save({html:original})
 const finding=mode=>({category:'integration',viewport:'1200×780',severity:'error',selector:'button',
   mode,check:'click button',message:mode+' · click button · fallo'})
 w.inspectDraft=async html=>({screenshots:[{path:import.meta.filename}],findings:
   /ambos/.test(html)?[finding('HTML'),finding('Player')]:[finding('HTML')]})
 const a=result(await submit(w,{id,html:page('<p>Uno</p>')}))
 const b=await patch(w,a,'Uno','ambos')
 assert.deepEqual(b.delta,{new:1,persistent:1,resolved:0})
 const final=await finish(w,b)
 assert.equal(final.quality,'restored')
 assert.equal(final.pending,1)
 assert.equal(await w.html(id),original)
})
