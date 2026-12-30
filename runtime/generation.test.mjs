import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {FrameTimings} from './frames/timing.mjs'
import {excerpt} from './context.mjs'
import {compactMedia,expandMedia,mediaId} from './frames/media.mjs'
import {usageCounter,totals,weighted,intervals} from './bench/usage.mjs'
import {compare} from './bench/compare.mjs'
import {submit,review} from './review.mjs'
import {connectTestServer,modes} from './test-client.mjs'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-generation-'))
process.env.RIQUEX_FRAME_METRICS='1'
const {workspace}=await import('./core.mjs')
test.after(closeCaptureBrowser)
const data=r=>JSON.parse(r.content[0].text)
const settings=(w,body)=>w.request('api/settings','PATCH',body)
const image='data:image/png;base64,'+'abcd'.repeat(1100)
const sample='<main>Galería</main><template><img src="'+image+'"></template>'

test('La consulta de precio agrupa CSS, importe y cálculo sin pedir otra lectura por coincidencias ya incluidas',()=>{
 const space=' '.repeat(800)
 const css='<style>.total{color:red}.total b{font-size:18px}</style>'
 const markup='<output class="total">6 US$</output>'
 const calc='<script>total.value=n*6</script>'
 const html=[css,markup,calc].join(space)
 const all=excerpt(html,['6 US$','total'])
 assert.equal(all.more,false)
 assert.equal(all.snippets.length,3)
 for(const part of [css,markup,calc])assert.ok(all.snippets.some(s=>s.html.includes(part)))
 for(const s of all.snippets)assert.equal(html.slice(s.start,s.start+s.html.length),s.html)
 const partial=excerpt(html,['total','otra'])
 assert.equal(partial.more,true)
 assert.deepEqual(partial.missing,['otra'])
 assert.equal(partial.snippets.length,2)
})

test('El contexto de una edición conserva los requisitos y permite recuperar estilos y documentación a demanda',async()=>{
 const w=await workspace('focused-edit')
 const html='<style>main{color:teal}</style><main>Texto</main>'
 const requirements={responsive:true,goals:['Conservar jerarquía'],fonts:[{family:'Manrope',selector:'main',weight:500}]}
 const {id}=await w.save({html,title:'Actual',requirements})
 const other=await w.save({html:'<style>main{color:navy}</style><main>Otro</main>',title:'Estilos'})
 const normal=await w.context(id,{match:'Texto'})
 assert.deepEqual(normal.styles,['color:teal'])
 assert.match(normal.kit.libraryDocs,/Context7/)
 await settings(w,{saveTokens:true})
 const r=await w.request('api/prompt','POST',{prompt:'Sustituye Texto por Primera',intentMode:'edit',selectedPrototypeId:id})
 assert.equal(r.data.prototype.id,id)
 assert.equal(r.message.split(id).length,2)
 const focused=await w.context(id,{match:['Texto','main']})
 assert.deepEqual(focused.requirements,normal.requirements)
 assert.equal(focused.baseVersion,normal.baseVersion)
 assert.ok(focused.kit.fonts.includes('Manrope'))
 assert.equal(focused.kit.libraryDocs,undefined)
 assert.equal(focused.styles,undefined)
 assert.equal(focused.snippets[0].html,html)
 assert.deepEqual((await w.context(id,{match:'Texto',styleFrom:other.id})).styles,['color:navy'])
 const summary=await w.context(id,{scope:'summary'})
 assert.deepEqual(summary.styles,normal.styles)
 assert.equal(summary.kit.libraryDocs,normal.kit.libraryDocs)
 await w.begin({action:'cancel',id})
 await w.request('api/prompt','POST',{prompt:'Usa la fuente Inter Tight y Swiper',intentMode:'edit',selectedPrototypeId:id})
 const external=await w.context(id,{match:'Texto'})
 assert.equal(external.kit.libraryDocs,normal.kit.libraryDocs)
 assert.ok(external.requirements.packages.some(p=>p.name==='swiper'))
 await w.begin({action:'cancel',id})
})

test('El ahorro reúne dos vistas de una edición adaptable y sigue mostrando cada corrección',async()=>{
 const w=await workspace('paired-edit')
 await settings(w,{saveTokens:true})
 const requirements={responsive:true,goals:['Conservar el título']}
 const {id}=await w.save({html:'<main><h1>Inicial</h1></main>',title:'Prueba',requirements})
 const {baseVersion}=await w.context(id)
 const first=await submit(w,{id,baseVersion,region:'main',patches:[{before:'Inicial',after:'Nuevo'}]})
 const info=data(first)
 assert.equal(info.incomplete,false)
 assert.deepEqual(info.goals,requirements.goals)
 assert.equal(info.scope.length,3)
 assert.deepEqual(info.evidence.map(e=>e[0]),info.scope.slice(0,2))
 assert.equal(first.content.filter(c=>c.type==='image').length,2)
 assert.equal(info.remaining,0)
 await assert.rejects(review(w,{id,ticket:info.ticket,action:'inspect',region:'main'}),/presupuesto/)
 let ticket=info.ticket
 for(const [before,after] of [['Nuevo','Segundo'],['Segundo','Final']]){
   const result=await review(w,{id,ticket,action:'patch',region:'h1',patches:[{before,after}]})
   const pass=data(result)
   assert.equal(pass.incomplete,false)
   assert.deepEqual(pass.scope,info.scope)
   assert.equal(pass.evidence.length,1)
   assert.equal(result.content.filter(c=>c.type==='image').length,1)
   assert.notEqual(pass.ticket,ticket)
   ticket=pass.ticket
 }
 const saved=data(await review(w,{id,ticket,action:'finish'}))
 assert.equal(saved.quality,'checked')
 assert.equal(saved.metrics.images,4)
 assert.match(await w.html(id),/Final/)
})

test('Una segunda captura ausente o duplicada no acredita una edición adaptable',async()=>{
 for(const duplicate of [false,true]){
   const w=await workspace('missing-view-'+duplicate)
   await settings(w,{saveTokens:true})
   const {id}=await w.save({html:'<main>Inicial</main>',title:'Dos vistas',requirements:{responsive:true}})
   const {baseVersion}=await w.context(id)
   const shot={label:'1200×780',yStart:0,yEnd:780}
   w.inspectDraft=async()=>({findings:[],testedViewports:[shot.label,'Mobile 390×820','Tablet 768×900'],
     screenshots:duplicate?[shot,shot]:[shot]})
   w.screenshotData=async()=>'AA=='
   const first=data(await submit(w,{id,baseVersion,patches:[{before:'Inicial',after:'Cambio'}]}))
   assert.ok(first.incomplete)
   assert.match(first.failure,/dos vistas/)
   assert.equal(data(await review(w,{id,ticket:first.ticket,action:'finish'})).quality,'incomplete')
 }
})

test('El ahorro conserva cada byte de las imágenes, limita el contexto al frame y permite pedir el original',async()=>{
 const w=await workspace('media')
 const {id}=await w.save({html:sample,title:'Fotos'})
 assert.equal((await w.context(id)).html,sample)
 await settings(w,{saveTokens:true})
 const compact=await w.context(id)
 assert.equal(compact.html,compactMedia(sample))
 assert.ok(compact.html.length<150)
 assert.equal(compact.reviewMode,'balanced')
 const full=await w.context(id,{scope:'frame'})
 assert.equal(full.html,sample)
 assert.equal(full.baseVersion,compact.baseVersion)
 assert.equal((await w.context(id,{match:'Galería'})).snippets[0].html,compact.html)
 const batch=await w.context(id,{match:['Galería','no existe','template','Galería']})
 assert.equal(batch.snippets.length,1)
 assert.equal(batch.snippets[0].html,compact.html)
 assert.deepEqual(batch.missing,['no existe'])
 const before=compact.html,after=before.replace('Galería','Archivo')
 const first=data(await submit(w,{id,baseVersion:compact.baseVersion,patches:[{before,after}]}))
 assert.ok(first.ticket)
 assert.ok(first.evidence.length)
 const draft=await w.context(id,{ticket:first.ticket})
 assert.equal(draft.html,after)
 const second=data(await review(w,{id,ticket:first.ticket,action:'patch',patches:[{before:after,after:after.replace('Archivo','Vistas')}]}))
 assert.ok(second.evidence.length)
 const final=data(await review(w,{id,ticket:second.ticket,action:'finish'}))
 assert.equal(final.quality,'checked')
 assert.equal(await w.html(id),sample.replace('Galería','Vistas'))
 await assert.rejects(submit(w,{id,baseVersion:compact.baseVersion,html:after}),/obsoleta/)
 assert.throws(()=>expandMedia({html:after},''),/desconocido/)
 for(const key of ['rq-media:',mediaId(image).slice(0,-1),mediaId(image)+'wrong','RQ-MEDIA:broken'])
   assert.throws(()=>expandMedia({html:'<img src="'+key+'">'},sample),/desconocido/)
})

test('Un adjunto pertenece a una sola reserva y se expande antes de revisar, guardar y exportar',async()=>{
 const w=await workspace('media-request')
 await settings(w,{saveTokens:true})
 const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const request=await w.request('api/prompt','POST',{prompt:'Ficha local',intentMode:'create',images:[{dataUrl:pixel}],submittedAt:Date.now()})
 const {id}=request.data.prototype
 const key=mediaId(pixel)
 assert.equal(request.message.includes(pixel),false)
 assert.ok(request.message.includes(key))
 assert.deepEqual((await w.context(id)).attachedMedia,[key])
 const html='<h1>Ficha</h1><img alt="" src="'+key+'">'
 await assert.rejects(submit(w,{html}),/desconocido/)
 const first=data(await submit(w,{id,html}))
 const feedback=(await w.panelState()).prototypes.find(p=>p.id===id).review
 const send=payload=>w.request('api/prototypes/'+id+'/timings','POST',payload)
 assert.equal((await send({...feedback,pass:3})).data.ok,false)
 assert.equal((await send(feedback)).data.ok,true)
 assert.equal((await send(feedback)).data.ok,false)
 const done=data(await review(w,{id,ticket:first.ticket,action:'finish'}))
 assert.equal(done.quality,'checked')
 const timing=w.timings.read(id)
 assert.ok(timing.draftMs<=timing.firstVisibleMs&&timing.firstVisibleMs<=timing.checkedMs)
 assert.equal(timing.from,'panel')
 assert.equal(w.intents.has(id),false)
 assert.equal(await w.html(id),html.replace(key,pixel))
 assert.ok((await w.request('api/prototypes/'+id+'/portable')).raw.includes(pixel))
})

test('Auto conserva adjuntos y origen sin reservar en consultas ni mezclar encargos simultáneos',async()=>{
 const w=await workspace('auto-request')
 await settings(w,{saveTokens:true})
 const ask=async dataUrl=>{
   const r=await w.request('api/prompt','POST',{prompt:'Usa Manrope',intentMode:'auto',images:[{dataUrl}],submittedAt:Date.now()})
   assert.ok(!r.data.prototype)
   assert.ok(!r.message.includes(dataUrl)&&r.message.includes(mediaId(dataUrl)))
   return r.message.match(/requestId ([a-f0-9-]{36})/)[1]
 }
 const first=await ask(image),second=await ask(image+'abcd')
 assert.equal((await w.state()).prototypes.length,0)
 const take=requestId=>w.begin({action:'create',requestId,title:'Reserva'})
 const other=await workspace('other-auto')
 await assert.rejects(other.begin({action:'create',requestId:first,title:'Reserva'}),/caducada/)
 const b=await take(second),a=await take(first)
 await assert.rejects(take(first),/utilizada/)
 assert.equal(w.timings.read(a.id).from,'panel')
 assert.deepEqual((await w.context(a.id)).attachedMedia,[mediaId(image)])
 assert.equal((await w.context(a.id)).requirements.fonts[0].family,'Manrope')
 assert.deepEqual((await w.context(b.id)).attachedMedia,[mediaId(image+'abcd')])
 await assert.rejects(submit(w,{id:b.id,html:'<img src="'+mediaId(image)+'">'}),/desconocido/)
 assert.equal(w.intents.get(a.id).attachments.get(mediaId(image)),image)
 for(const frame of [a,b])await w.begin({action:'cancel',id:frame.id})
 assert.equal(w.autoRequests.size,0)
})

test('No se pierde la selección, una reserva o una referencia fijada al acotar la lista',async()=>{
 const w=await workspace('compact-list')
 await settings(w,{saveTokens:true})
 const frames=[]
 for(let i=0;i<12;i++)frames.push(await w.save({html:'<h1>Local</h1>',title:'Ficha '+i}))
 const selected=frames[0].id
 const active=await w.begin({action:'create',title:'En curso'})
 const state=w.state.bind(w)
 const references=Array.from({length:8},(_,i)=>({id:'r'+i,title:'Referencia '+i,desktopImagePath:'shot'+i}))
 w.state=async()=>({...await state(),references})
 await w.request('api/ui-context','POST',{conversationId:'local',selectedPrototypeIds:[selected],pinnedReferenceIds:['r7']})
 const ctx=await w.context()
 assert.equal(ctx.references.length+ctx.moreReferences,8)
 assert.equal(ctx.references.find(r=>r.id==='r7').desktopImagePath,'shot7')
 assert.deepEqual((await w.context(selected)).references.map(r=>r.id),['r7'])
 assert.ok(ctx.prototypes.some(p=>p.id===selected))
 assert.ok(ctx.prototypes.some(p=>p.id===active.id))
 assert.equal(ctx.prototypes.length+ctx.moreFrames,13)
 assert.equal((await w.context(undefined,{scope:'all'})).prototypes.length,13)
 await w.begin({action:'cancel',id:active.id})
 assert.equal(w.timings.read(active.id),null)
})

test('Las marcas de pintura ignoran versiones antiguas, pases sustituidos y solicitudes simultáneas',()=>{
 let clock=200
 const m=new FrameTimings(true,()=>clock)
 m.start('a',150);m.start('b')
 m.audit('a',1)
 const first={run:m.read('a').run,pass:1,phase:'analysis'}
 assert.equal(m.painted('b',first,first),false)
 m.audit('a',2)
 assert.equal(m.painted('a',first,first),false)
 m.start('a');m.audit('a',1)
 assert.equal(m.painted('a',first,first),false)
 clock=400
 m.publish('a','incomplete')
 assert.equal(m.read('a').publishedMs,200)
 assert.equal(m.read('a').checkedMs,undefined)
 m.clear()
 assert.equal(m.read('b'),null)
})

const usage=(inputTokens,cachedInputTokens,outputTokens)=>({inputTokens,cachedInputTokens,outputTokens,
 reasoningOutputTokens:Math.floor(outputTokens/2),totalTokens:inputTokens+outputTokens})
const rates={input:200,cached:10,output:1000}
const verification={verified:2,failed:0,partial:0,unverified:0}
test('Dos herramientas solapadas no inflan la duración y una medición truncada queda sin datos',()=>{
 const row={turnMs:100,publishedMs:90,events:[{at:40,end:75},{at:20,end:50},{at:30,end:35},{at:80,end:90}]}
 assert.deepEqual(intervals(row),{toolsMs:65,otherMs:35,afterPublishMs:10})
 assert.equal(intervals({...row,events:[{at:1}]}),null)
 assert.equal(intervals({...row,turnMs:60}),null)
})

test('Se reconcilia el uso acumulado sin duplicar respuestas, otros hilos o razonamiento',()=>{
 const count=usageCounter('one',usage(120,40,12))
 const push=(total,threadId='one',turnId='a')=>count.update({threadId,turnId,tokenUsage:{total}})
 assert.equal(count.report(),null)
 assert.equal(push(usage(140,40,30),'other'),false)
 assert.equal(push(usage(220,115,32)),true)
 assert.equal(push(usage(220,115,32)),false)
 assert.equal(push(usage(300,115,64),'one','b'),false)
 assert.deepEqual(count.report(),{...usage(100,75,20),uncachedInputTokens:25,updates:1})
 assert.equal(weighted(count.report(),rates),0.02575)
 assert.throws(()=>push(usage(140,40,32)),/retrocedió/)
 assert.throws(()=>push(usage(240,280,32)),/incoherentes/)
})

test('Los intentos incompletos cuestan, nunca se acreditan como verificados y el uso ausente no vale cero',()=>{
 const ok={status:'completed',quality:'checked',pending:0,passes:1,captures:1,visual:true,functional:true,usage:usage(100,75,20),verification}
 const failed={...ok,quality:'incomplete',pending:1}
 assert.equal(totals([{...ok,verification:undefined}],rates).approved,0)
 assert.equal(totals([failed],rates).creditsPerAccepted,null)
 assert.equal(totals([ok,{...failed,usage:null}],rates).tokensPerAccepted,null)
 const batch=totals([ok,failed,{...ok,visual:false},{...ok,status:'budget'}],rates)
 assert.equal(batch.approved,1)
 assert.equal(batch.tokensPerAccepted,480)
 assert.equal(batch.creditsPerAccepted,0.103)
})

test('Directo evita sugerencias, manifiestos y auditorías, conserva adjuntos y protege la edición en curso',async()=>{
 const w=await workspace('direct-delivery')
 const other=await workspace('direct-other')
 assert.equal((await w.s.readSettings()).directMode,false)
 await settings(w,{directMode:true,saveTokens:true,reviewMode:'full'})
 assert.equal((await other.s.readSettings()).directMode,false)
 w.refs.matchForPrompt=async()=>assert.fail('No se debe consultar la biblioteca')
 w.inspectDraft=async()=>assert.fail('No se debe iniciar una revisión')
 const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const request=await w.request('api/prompt','POST',{prompt:'Ficha de librerías como Swiper',intentMode:'create',
   images:[{dataUrl:pixel}],useCuratedReferences:true,viewport:'mobile',interactive:false})
 const {id}=request.data.prototype
 assert.match(request.message,/"directMode":true/)
 assert.doesNotMatch(request.message,/suggestedRequirements|Context7|finish|pruebas|riquex_dependencies/)
 assert.ok(request.message.includes(mediaId(pixel))&&!request.message.includes(pixel))
 const html='<h1>Ficha</h1><img alt="" src="'+mediaId(pixel)+'">'
 const saved=data(await submit(w,{id,html}))
 assert.deepEqual(saved,{id,status:'ready',directMode:true,quality:'off'})
 const frame=await w.frame(id)
 assert.equal(frame.viewport,'mobile')
 assert.equal(frame.interactive,false)
 assert.equal(frame.generationStatus,'ready')
 assert.equal(frame.requirements?.packages,undefined)
 assert.ok((await w.html(id)).includes(pixel))
 const edit=await w.request('api/prompt','POST',{prompt:'Corrige el título',intentMode:'edit',selectedPrototypeId:id})
 assert.equal(edit.data.prototype.id,id)
 await settings(w,{directMode:false})
 const ctx=await w.context(id)
 assert.equal(ctx.directMode,true)
 assert.equal(ctx.reviewMode,'off')
 assert.equal(ctx.guidance,undefined)
 assert.equal(ctx.saveTokens,undefined)
 await assert.rejects(submit(w,{id,html}),/baseVersion/)
 await assert.rejects(submit(w,{id,baseVersion:'old',html}),/obsoleta/)
 const result=data(await submit(w,{id,baseVersion:ctx.baseVersion,patches:[{before:'Ficha',after:'Detalle'}]}))
 assert.equal(result.directMode,true)
 assert.equal((await w.state()).prototypes.length,1)
 assert.equal(await w.html(id),html.replace('Ficha','Detalle').replace(mediaId(pixel),pixel))
 const restored=await w.context(id)
 assert.equal(restored.saveTokens,true)
 assert.equal(restored.reviewMode,'full')
 assert.equal(w.intents.has(id),false)
})

test('Directo no anula una revisión que ya se pidió ni permite gastar dos veces una solicitud Auto',async()=>{
 const w=await workspace('direct-in-flight')
 const p=await w.request('api/prompt','POST',{prompt:'Prueba normal',intentMode:'create'})
 await settings(w,{directMode:true})
 const id=p.data.prototype.id
 const draft=data(await submit(w,{id,html:'<h1>Título</h1>'}))
 assert.ok(draft.ticket&&draft.evidence.length)
 assert.equal(data(await review(w,{id,ticket:draft.ticket,action:'finish'})).quality,'checked')
 const r=await w.request('api/prompt','POST',{prompt:'Otra propuesta',intentMode:'auto'})
 const requestId=r.message.match(/requestId ([a-f0-9-]{36})/)[1]
 const save=()=>submit(w,{requestId,html:'<main>Una sola vez</main>'})
 const attempts=await Promise.allSettled([save(),save()])
 assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1)
 assert.match(attempts.find(a=>a.status==='rejected').reason.message,/utilizada/)
 assert.equal((await w.state()).prototypes.length,2)
})

for(const mode of modes)test(mode+' · Auto directo admite una sola entrega, preguntas sin reserva y edición por versión',async t=>{
 const {call}=await connectTestServer(t,mode)
 const ui=(path,body)=>call('riquex_ui',{path,method:'POST',body})
 await call('riquex_ui',{path:'api/settings',method:'PATCH',body:{directMode:true,reviewMode:'balanced'}})
 const ask=async(prompt,options={})=>{
   const r=await ui('api/prompt',{intentMode:'auto',prompt,viewport:'mobile',interactive:false,...options})
   assert.equal(r.data.prototype,undefined)
   assert.doesNotMatch(r.message,/riquex_begin|suggestedRequirements/)
   return r.message.match(/requestId ([a-f0-9-]{36})/)[1]
 }
 await ask('¿Qué color recomiendas?')
 assert.equal((await call('riquex_context')).prototypes.length,0)
 const requestId=await ask('Crea una ficha')
 const input={requestId,html:'<main>Original</main>',title:'Ficha'}
 await assert.rejects(call('riquex_frame',input,'otro'),/ajena/)
 const created=await call('riquex_frame',input)
 assert.equal(created.quality,'off')
 assert.equal(created.ticket,undefined)
 await assert.rejects(call('riquex_frame',input),/utilizada/)
 const {id}=created
 const edit=await ask('Cambia el título',{selectedPrototypeId:id})
 const ctx=await call('riquex_context',{id})
 assert.equal(ctx.prototypes[0].viewport,'mobile')
 assert.equal(ctx.prototypes[0].interactive,false)
 const changed=await call('riquex_frame',{requestId:edit,id,baseVersion:ctx.baseVersion,patches:[{before:'Original',after:'Final'}]})
 assert.equal(changed.id,id)
 assert.equal(changed.directMode,true)
 assert.equal((await call('riquex_context',{id})).html,'<main>Final</main>')
 assert.equal((await call('riquex_context')).prototypes.length,1)
})

for(const mode of modes)test(mode+' · la revisión detecta y vuelve a medir el contraste de una edición adaptable',async t=>{
 const {call}=await connectTestServer(t,mode)
 const set=body=>call('riquex_ui',{path:'api/settings',method:'PATCH',body})
 await set({reviewMode:'off'})
 const html='<style>article{width:240px;height:220px;position:relative;background:white}svg{position:absolute;inset:0}'+
   'span{color:white;position:absolute;top:22px;left:16px;font:bold 16px sans-serif}</style>'+
   '<article><svg width="240" height="220"><rect width="240" height="220" fill="#142534"/></svg><span>01</span></article>'
 const {id}=await call('riquex_frame',{title:'Galería',html,requirements:{responsive:true}})
 await set({reviewMode:'balanced',saveTokens:true})
 const {baseVersion}=await call('riquex_context',{id})
 const css='@media(max-width:550px){article span{color:#122535}}'
 const draft=await call('riquex_frame',{id,baseVersion,patches:[{before:'</style>',after:css+'</style>'}]})
 assert.equal(draft.incomplete,false)
 assert.equal(draft.evidence.length,2)
 assert.deepEqual(draft.findingCodes,['contrast.image'])
 assert.match(draft.findings[0][0],/390×820/)
 const fixed=await call('riquex_review',{id,ticket:draft.ticket,action:'patch',patches:[{before:css,after:css.replace('#122535','#fff1dc')}]})
 assert.equal(fixed.total,0)
 assert.equal(fixed.delta.resolved,1)
 assert.ok(fixed.evidence[0][0].includes('390×820'))
 assert.equal((await call('riquex_review',{id,ticket:fixed.ticket,action:'finish'})).quality,'checked')
})

for(const mode of modes)test(mode+' · se reintenta solo la validación del manifiesto sin repetir HTML ni saltar capturas',async t=>{
 const {call,c}=await connectTestServer(t,mode)
 const schema=(await c.listTools()).tools.find(x=>x.name==='riquex_frame').inputSchema.properties
 assert.equal(schema.requirements.properties.interactions.maxItems,6)
 const reserve=async(thread='demo')=>{
   await call('riquex_ui',{path:'api/settings',method:'PATCH',body:{saveTokens:true}},thread)
   return (await call('riquex_begin',{action:'create',title:'Edición'} ,thread)).id
 }
 const id=await reserve(),other=await reserve(),foreign=await reserve('foreign')
 const html='<main>Galería</main><style>@media(max-width:600px){main{font-size:18px}}</style>'
 const invalid={interactions:Array(7).fill({action:'click',selector:'button',expect:'dialog'})}
 const fail=async id=>{
   const r=await c.callTool({name:'riquex_frame',arguments:{id,html,requirements:invalid},_meta:{threadId:'demo'}})
   assert.equal(r.isError,true)
   const retryId=r.content[0].text.match(/retryId ([a-f0-9-]{36})/)?.[1]
   assert.ok(retryId)
   assert.ok(!r.content[0].text.includes(html))
   return retryId
 }
 const retryId=await fail(id)
 assert.notEqual((await call('riquex_context',{id})).html,html)
 const retry={retryId,requirements:{responsive:true}}
 await assert.rejects(call('riquex_frame',{id:foreign,...retry},'foreign'),/caducado/)
 await assert.rejects(call('riquex_frame',{id:other,...retry}),/caducado/)
 await assert.rejects(call('riquex_frame',{id,...retry,html}),/solo id/)
 await assert.rejects(call('riquex_frame',{id,...retry,requirements:invalid}),/requirements/)
 const valid=await call('riquex_frame',{id,...retry})
 assert.ok(valid.ticket&&valid.evidence.length)
 assert.ok(valid.scope.some(s=>s.includes('390×820')))
 await assert.rejects(call('riquex_review',{action:'inspect',id,ticket:valid.ticket,region:'main',target:'Otro 390x820'}),/scope/)
 const inspected=await call('riquex_review',{action:'inspect',id,ticket:valid.ticket,region:'main',target:'Mobile 390x820'})
 assert.ok(inspected.view.includes('390×820'))
 assert.equal((await call('riquex_review',{id,ticket:valid.ticket,action:'finish'})).quality,'checked')
 assert.equal((await call('riquex_context',{id})).html,html)
 await assert.rejects(call('riquex_frame',{id,...retry}),/caducado/)
 const stale=await fail(other)
 await call('riquex_ui',{path:'api/prototypes/'+other,method:'PATCH',body:{width:900}})
 await assert.rejects(call('riquex_frame',{id:other,...retry,retryId:stale}),/caducado/)
 await call('riquex_begin',{action:'cancel',id:other})
 await call('riquex_begin',{action:'cancel',id:foreign},'foreign')
})

test('Una pareja incompleta no acredita cambios de latencia ni permite mezclar configuraciones',()=>{
 const row={model:'piloto',effort:'medium',kind:'edit',rates,limit:10,status:'completed',quality:'checked',
   briefKey:'mismo',timeoutMs:12000,reviewMode:'balanced',verification,
   captures:1,passes:1,pending:0,visual:true,functional:true,usage:usage(100,75,20)}
 const control={...row,saving:false,draftMs:130,checkedMs:150,quality:'incomplete',pending:2}
 const saving={...row,saving:true,draftMs:65,checkedMs:110}
 const pair={id:'cambio',control,saving}
 const r=compare([pair])
 assert.equal(r.latency.checkedMs.pairs,0)
 assert.equal(r.latency.firstVisibleMs.reduction,null)
 assert.equal(r.latency.draftMs.reduction,.5)
 assert.equal(r.latency.draftMs.control.p90,null)
 assert.equal(r.gains.creditsPerAccepted,null)
 assert.throws(()=>compare([pair,pair]),/repetida/)
 assert.throws(()=>compare([{...pair,saving:{...saving,model:'otro'}}]),/diferentes/)
 assert.throws(()=>compare([{...pair,saving:{...saving,briefKey:'distinto'}}]),/diferentes/)
 assert.throws(()=>compare([{...pair,control:{...control,briefKey:undefined},saving:{...saving,briefKey:undefined}}]),/diferentes/)
})
