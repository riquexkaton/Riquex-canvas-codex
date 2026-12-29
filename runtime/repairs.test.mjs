import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {requirementsFromPrompt} from './kit.mjs'
import {suggestPatch} from './repairs/suggest.mjs'
import {submit,review,applyChanges} from './review.mjs'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-repair-test-'))
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const page=(css,body='<p id="pie">Condiciones de envío</p>')=>'<html><head><style>'+css+'</style></head><body>'+body+'</body></html>'
const read=r=>JSON.parse(r.content[0].text)
const apply=(w,{id,ticket,suggestedPatch})=>review(w,{id,ticket,action:'patch',patches:suggestedPatch.patches}).then(read)
const finish=(w,{id,ticket})=>review(w,{id,ticket,action:'finish'}).then(read)

test('Los recursos excluidos del encargo no se piden y se mantienen las instrucciones siguientes',()=>{
 assert.deepEqual(requirementsFromPrompt('Sin GSAP ni Lenis, usa Inter y Swiper.js'),{fonts:[{family:'Inter'}],packages:[{name:'swiper'}]})
 assert.deepEqual(requirementsFromPrompt('No utilices la tipografía “Roboto Mono” ni la fuente Roboto. Diseño adaptable'),{responsive:true})
 assert.deepEqual(requirementsFromPrompt('Evita usar Swiper y Anime.js, sin diseño responsive'),{})
 assert.deepEqual(requirementsFromPrompt('Sin perder el menú, usa Lenis y GSAP'),{libraries:['gsap','lenis']})
})

test('Las sugerencias omiten selectores inesperados, colores contradictorios y fuentes ambiguas',()=>{
 const html=page('')
 const ink={category:'contrast',selector:'#pie',suggestedColor:'#000'}
 for(const selector of ['body','*','#foo,body','p</style><script>alert(1)</script>','[class]','p\\:x']){
   assert.equal(suggestPatch(html,{},[{...ink,selector}]),undefined)
 }
 assert.equal(suggestPatch(html,{},[ink,{...ink,suggestedColor:'#fff'}]),undefined)
 assert.equal(suggestPatch(html.replace('</head>','</head></head>'),{},[ink]),undefined)
 const font={category:'integration',fontTarget:'#pie',selector:'p',check:'Inter 400',mode:'HTML'}
 const fonts=[{selector:'p',family:'Inter',weight:400}]
 assert.equal(suggestPatch(html,{fonts},[font]),undefined)
 const pair=[font,{...font,mode:'Player'}]
 assert.equal(suggestPatch(html,{fonts:[...fonts,{...fonts[0],weight:600}]},pair),undefined)
 assert.equal(suggestPatch(html,{fonts:[{selector:'p',family:'</style>',digest:'x'}]},pair),undefined)
})

test('Una propuesta mixta usa solo el problema medido y exige una comprobación nueva',async()=>{
 const w=await workspace('verified-auto')
 const html=page('#pie{color:#eee}#autor{font-family:Arial}', '<h2 id="autor">Ana</h2><p id="pie">Condiciones de envío</p>')
 const first=read(await submit(w,{html,requirements:{fonts:[{family:'Inter',weight:700,selector:'h2'}]}}))
 const {id}=first
 assert.deepEqual(first.suggestedPatch.targets.sort(),['#autor','#pie'])
 const next=await apply(w,first)
 assert.equal(next.total,0)
 assert.equal(next.incomplete,false)
 assert.equal(next.suggestedPatch,undefined)
 assert.equal(next.verification.cached,undefined)
 assert.equal(next.delta.resolved,3)
 const published=await finish(w,next)
 assert.equal(published.quality,'checked')
 const saved=await w.html(id)
 assert.match(saved,/#autor\{font-family:"Inter";font-weight:700\}/)
 assert.match(saved,/#pie\{color:#000\}/)
 assert.equal(saved.split('<body>')[1],html.split('<body>')[1])
})

test('Se descarta y conserva recuperable un parche local sin efecto',async()=>{
 const w=await workspace('reject-auto')
 const html=page('#pie{color:#ddd!important}')
 const first=read(await submit(w,{html}))
 const next=await apply(w,first)
 assert.equal(next.proposalRejected,true)
 assert.equal(next.suggestedPatch,undefined)
 const result=await finish(w,next)
 assert.equal(result.quality,'restored')
 assert.equal(result.pending,1)
 assert.equal(result.metrics.corrections.resolved,0)
 const ctx=await w.context(result.id,{recovery:true})
 assert.equal(ctx.html,html)
 assert.equal(ctx.baseVersion,ctx.recovery.baseVersion)
 assert.match(ctx.recovery.html,/data-rq-repair/)
})

test('La propuesta respeta la especificidad de la clase de un titular y un texto recortado',async()=>{
 const w=await workspace('class-repair')
 const html=page('.titular{font-family:Arial}.ayuda{height:24px;line-height:24px;overflow:hidden}',
   '<h2 class="titular">Calendario</h2><p class="ayuda">Primera línea<br>Segunda línea</p>')
 const first=read(await submit(w,{html,requirements:{fonts:[{family:'Manrope',selector:'h2'}]}}))
 assert.deepEqual(first.suggestedPatch.targets.sort(),['h2.titular','p.ayuda'])
 const next=await apply(w,first)
 assert.equal(next.total,0)
 assert.equal((await finish(w,next)).quality,'checked')
})

test('La protección de la propuesta respeta la regresión crítica respecto al original',async()=>{
 const w=await workspace('protect-base')
 const base=page('')
 const {id}=await w.save({html:base})
 const first=read(await submit(w,{id,html:page('#pie{min-width:1900px}') }))
 const failed=await apply(w,first)
 assert.ok(failed.proposalRejected)
 const end=await finish(w,failed)
 assert.equal(end.publishedPass,0)
 assert.equal(end.pending,0)
 assert.equal(await w.html(id),base)
})

test('Una edición posterior irrelevante no desactiva la protección contra regresiones en móvil',async()=>{
 const html=page('#pie{color:#ddd}@media(max-width:500px){#pie{background:#000}}')
 for(const repair of [false,true]){
   const w=await workspace('guard-mobile-'+repair)
   const first=read(await submit(w,{html}))
   const next=await apply(w,first)
   assert.ok(next.proposalRejected)
   assert.ok(next.delta.new)
   const patch=repair?{before:'background:#000',after:'background:#fff'}:{before:'envío',after:'entrega'}
   const third=read(await review(w,{id:first.id,ticket:next.ticket,action:'patch',patches:[patch]}))
   const end=await finish(w,third)
   if(repair){
     assert.equal(end.quality,'checked')
     assert.match(await w.html(first.id),/background:#fff/)
   }else{
     assert.equal(end.publishedPass,1)
     assert.equal(end.quality,'restored')
     assert.equal(await w.html(first.id),html)
   }
 }
})

test('Solo se ofrecen cambios en revisiones editables y nunca se aplican al terminar sin patch',async()=>{
 const w=await workspace('manual-repairs')
 const html=page('#pie{color:#ddd}')
 const {id}=await w.save({html})
 for(const mode of ['report','fix']){
   const res=await w.request('api/prototypes/'+id+'/visual-review','POST',{mode})
   const first=JSON.parse(res.message.split('\n')[1])
   assert.equal(!!first.suggestedPatch,mode==='fix')
   assert.equal((await finish(w,first)).quality,'pending')
   assert.equal(await w.html(id),html)
 }
})
test('Un objetivo solicitado debe existir y permanecer visible en movimiento reducido',async()=>{
 const w=await workspace('hidden-target')
 // Unlike a CSS rule, this decision is made once, before the first paint.
 const onLoad='<script>if(matchMedia("(prefers-reduced-motion: reduce)").matches)document.querySelector("#pie").hidden=true</script>'
 for(const [html,motionTarget] of [
   [page('@media(prefers-reduced-motion:reduce){#pie{visibility:hidden}}'),'#pie'],
   [page('@media(prefers-reduced-motion:reduce){#pie{display:none}}'),'#pie'],
   [page('','<p id="pie">Condiciones de envío</p>'+onLoad),'#pie'],
   [page(''),'#ausente']
 ]){
   const first=read(await submit(w,{html,requirements:{motionTarget}}))
   const integrations=first.findings.filter(f=>f[1]==='integration')
   const reduced=integrations.find(f=>f[3].startsWith('Movimiento reducido · Contenido visible'))
   assert.equal(reduced?.[2],motionTarget,JSON.stringify(integrations))
   assert.equal(reduced[5],'failed')
   if(motionTarget==='#pie')assert.equal(integrations.length,1)
   assert.equal((await finish(w,first)).quality,'pending')
 }
})

test('Un ajuste de opacidad inline solo cambia el atributo del dueño y admite documentos con head implícito',()=>{
 const original='<style>p{color:#ddd}</style><div style="padding:5px; opacity: 0"><section>Sección informativa</section></div><p>Descripción</p>'
 const problems=[{category:'hidden-section',selector:'section',opacityTarget:'div'},
   {category:'contrast',selector:'p',suggestedColor:'#000'}]
 const fix=suggestPatch(original,{},problems)
 assert.equal(fix.patches.length,2)
 const html=applyChanges(original,fix.patches)
 assert.ok(html.includes('style="padding:5px; opacity: 1"'))
 assert.match(html,/p\{color:#000\}/)
 assert.equal(suggestPatch('<p id="a" id="b">Texto</p>',{},problems),undefined)
})

test('La reparación adaptable cambia una única declaración, conserva el punto de corte y evita reglas compartidas',()=>{
 const findings=[{category:'hidden-section',selector:'#coste',revealTarget:'#coste'}]
 const body='<section id="coste">Resumen de la reserva</section>'
 const html=page('@media (max-width: 42em){#coste{padding: 3px; display: none;}}',body)
 const fix=suggestPatch(html,{},findings)
 assert.equal(applyChanges(html,fix.patches),html.replace('display: none','display: block'))
 for(const rule of ['#coste{display:none}','@media print{#coste{display:none}}',
   '@media(max-width:500px){#coste,#panel{display:none}}','@media(max-width:500px){#coste{display:none!important}}',
   '@media(max-width:500px){#coste{display:none}}@media(max-width:400px){#coste{display:none}}']){
   assert.equal(suggestPatch(page(rule,body),{},findings),undefined)
 }
})

test('La propuesta de GSAP requiere el destino explícito, ambas mediciones y ausencia de una animación propia',async()=>{
 const w=await workspace('gsap-missing')
 const html=page('', '<h1 id="portada">Galería</h1>')
 const requirements={motionTarget:'#portada',libraries:['gsap']}
 const first=read(await submit(w,{html,requirements}))
 assert.deepEqual(first.suggestedPatch.targets,['#portada'])
 const next=await apply(w,first)
 assert.equal(next.total,0,JSON.stringify(next.findings))
 assert.equal((await finish(w,next)).quality,'checked')
 assert.match(await w.html(first.id),/prefers-reduced-motion: reduce/)
 const pair=['Player','HTML'].map(mode=>({mode,category:'integration',check:'GSAP',status:'failed',idleTarget:'#portada'}))
 assert.equal(suggestPatch(html,{},pair),undefined)
 assert.equal(suggestPatch(html,requirements,pair.slice(0,1)),undefined)
 assert.equal(suggestPatch(html.replace('</body>','<script>gsap.to("#portada",{x:8})</script></body>'),requirements,pair),undefined)
})

test('Una propuesta con dos cambios recupera el original completo ante un fallo nuevo en móvil',async()=>{
 const w=await workspace('guard-two')
 const html=page('#pie{color:#eee}@media(max-width:500px){#pie{background:black}}',
   '<div style="opacity:0"><section>Información de contacto</section></div><p id="pie">Horario de atención</p>')
 const first=read(await submit(w,{html}))
 assert.equal(first.suggestedPatch.patches.length,2)
 const next=await apply(w,first)
 assert.equal(next.proposalRejected,true)
 assert.equal((await finish(w,next)).quality,'restored')
 assert.equal(await w.html(first.id),html)
})
