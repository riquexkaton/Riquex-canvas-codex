import assert from 'node:assert/strict'
import test from 'node:test'
import {
  IMPECCABLE_COMMANDS, ImpeccableCommandSchema, detectImpeccableSlashCommand,
  isReadOnlyImpeccableCommand, InspectorEventSchema, isInspectorCommand,
  CanvasSettingsSchema, PrototypeMetaSchema, UiContextPayloadSchema
} from './adapters/shared.mjs'

test('el catálogo público y la detección comparten comandos y modos de lectura',()=>{
  const ids=IMPECCABLE_COMMANDS.map(c=>c.id)
  assert.equal(new Set(ids).size,ids.length)
  // The skill also has two project-level commands, outside the frame menu.
  assert.deepEqual(ImpeccableCommandSchema.options.filter(id=>!ids.includes(id)).sort(),['document','extract'])
  for(const {id} of IMPECCABLE_COMMANDS){
    assert.equal(ImpeccableCommandSchema.parse(id),id)
    assert.deepEqual(detectImpeccableSlashCommand(' /'+id.toUpperCase()+'  prueba '),{command:id,rest:'prueba'})
    assert.equal(isReadOnlyImpeccableCommand(id),['audit','critique','fix-slop'].includes(id))
  }
  for(const text of ['audit','/','/auditor','/document','/extract','texto /audit'])assert.equal(detectImpeccableSlashCommand(text),null)
})

test('el protocolo del inspector conserva los mensajes anteriores y rechaza datos inválidos',()=>{
  const prototypeId='frame-1'
  for(const msg of [
    {type:'rq:set-mode',mode:'pick'},
    {type:'rq:pick-at',prototypeId,x:10,y:30},
    {type:'rq:set-full-height',enabled:true,baseViewportHeight:600},
    {type:'rq:track-selectors',selectors:[{commentId:'test',selector:'.hero'}]},
    {type:'rq:set-theme',intensity:70}
  ])assert.equal(isInspectorCommand(msg),true)
  for(const msg of [null,{type:'rq:set-mode',mode:'format'},
    {type:'rq:track-selectors',selectors:[{}]},{type:'rq:pick-at',prototypeId,x:NaN,y:1},
    {type:'rq:set-full-height',enabled:'false'}])assert.equal(isInspectorCommand(msg),false)
  const click={type:'rq:artboard-clicked',prototypeId,relX:2,relY:3}
  const picked={...click,type:'rq:element-picked',dom:{selector:'#title',tagName:'h1'}}
  const parse=msg=>InspectorEventSchema.safeParse(msg).success
  for(const msg of [click,picked,{type:'rq:bridge-ready',prototypeId},
    {type:'rq:content-height',prototypeId,height:500},
    {type:'rq:pin-positions',prototypeId,positions:{test:{x:1,y:2,visible:false}}}])assert.equal(parse(msg),true)
  for(const msg of [{...picked,dom:{}},{...click,prototypeId:'bad"]'},{...click,relX:Infinity},
    {type:'rq:content-height',prototypeId,height:'700'}])assert.equal(parse(msg),false)
})

test('metadatos, ajustes y contexto anteriores siguen sin necesitar campos nuevos',()=>{
  const old={id:'a',title:'A',width:900,height:640,x:0,y:0,createdAt:'2025',updatedAt:'2025'}
  const frame=PrototypeMetaSchema.parse({...old,review:{pass:1}})
  assert.equal(frame.generationStatus,'ready')
  assert.ok(!('review' in frame))
  assert.equal(CanvasSettingsSchema.parse({version:2}).reviewMode,'balanced')
  assert.deepEqual(UiContextPayloadSchema.parse({conversationId:'a'}).pinnedReferenceIds,[])
})

test('cambiar la traducción no crea o esconde hallazgos ni autoriza una reparación',async()=>{
  const {keys}=await import('./review/evidence.mjs')
  const {javascriptError}=await import('./verification/javascript.mjs')
  const {suggestPatch}=await import('./repairs/suggest.mjs')
  const html='<!doctype html><html><head></head><body><script>localStorage.getItem("borrador");</script></body></html>'
  const detail=javascriptError("Failed to read the 'localStorage' property from 'Window': sandboxed")
  const issue={mode:'Player',category:'integration',selector:'#a',check:'JavaScript',
    status:'failed',severity:'error',...detail,message:'El navegador bloqueó el acceso'}
  const translated={...issue,message:'Storage unavailable'}
  assert.deepEqual(keys([issue]),keys([translated]))
  assert.equal(keys([issue,translated,{...issue,code:'javascript.dom.null-text'}]).size,2)
  const proposal=suggestPatch(html,{},[issue])
  assert.ok(proposal?.patches?.length)
  assert.deepEqual(suggestPatch(html,{},[translated]),proposal)
  assert.equal(suggestPatch(html,{},[{...issue,code:'javascript.exception',message:detail.evidence.error}]),undefined)
})

test('los glifos de una familia distinta mantienen el requisito pendiente',async()=>{
  const {decideGlyphs}=await import('./verification/font-decision.mjs')
  const system={familyName:'Arial',glyphCount:8,isCustomFont:false}
  const face={family:'Marca',required:true,web:false,generic:false,supported:true}
  assert.equal(decideGlyphs(face,[system],'Actividad').code,'font.required.substituted')
  assert.equal(decideGlyphs({...face,required:false},[system],'Actividad').code,'font.optional.substituted')
  assert.equal(decideGlyphs(face,[],'Actividad'),undefined)
  assert.equal(decideGlyphs({...face,web:true},[{...system,familyName:'Marca'}],'Actividad').status,'failed')
  const custom={...system,familyName:'Marca',isCustomFont:true}
  assert.equal(decideGlyphs(face,[custom,{...system,glyphCount:1}],'Pedidos ☀').status,'verified')
  assert.equal(decideGlyphs(face,[custom,{...system,glyphCount:2}],'Pedidos 文本').code,'font.glyphs.mixed')
})

test('Cambiar el otro elemento de un solapamiento sí modifica su identidad',async()=>{
  const {keys}=await import('./review/evidence.mjs')
  const first={category:'overlap',code:'layout.overlap',selector:'#title',evidence:{target:'#prev'},
    message:'Title overlaps Previous',viewport:'390×844, 768×1024'}
  const second={...first,evidence:{target:'#next'}}
  const translated={...first,message:'El título tapa el botón Anterior'}
  assert.equal(keys([first,translated,second]).size,4)
  assert.deepEqual(keys([first]),keys([translated]))
})

test('una propuesta con un recurso pesado no cruza de frame, ticket, pase ni versión',async()=>{
  const {offer}=await import('./review/offer.mjs')
  const {resolvePatches}=await import('./review/proposals.mjs')
  for(const large of ['before','after']){
    const d={id:'a',snapshot:{version:'v1'},ticket:'ticket',pass:1,findings:[
      {selector:'#a',code:'media.image.broken',category:'broken-media'},
      {selector:'#b',code:'contrast.low',category:'contrast'}
    ]}
    const patches=[{before:'old',after:'new',[large]:'large-private-payload'.repeat(420)}]
    const candidate={asset:{bytes:8400,mime:'image/webp',sha256:'digest'},targets:['#a'],patches}
    const response=offer(d,true,candidate)
    assert.ok(response.proposalId)
    assert.doesNotMatch(JSON.stringify(response),/large-private-payload|preconditions|patches/)
    assert.deepEqual(response.evidence,['media.image.broken'])
    const request={action:'patch',proposalId:response.proposalId}
    assert.deepEqual(resolvePatches(d,request),patches)
    for(const changed of [{id:'b'},{ticket:'other'},{pass:2},{snapshot:{version:'v2'}}]){
      assert.throws(()=>resolvePatches({...d,...changed},request),/este pase/)
    }
    for(const changed of [{action:'finish'},{patches},{proposalId:'adivinado'},{dependencies:{}}]){
      assert.throws(()=>resolvePatches(d,{...request,...changed}),/este pase/)
    }
    offer(d,false)
    assert.throws(()=>resolvePatches(d,request),/este pase/)
  }
})

test('la instantánea se mantiene al cambiar los requisitos del frame original',async()=>{
  const {frameSnapshot,sameWorkspace}=await import('./frames/version.mjs')
  const w={resetId:'first',s:{workspaceDir:'uno'}}
  const p={id:'frame',width:390,height:820,viewport:'mobile',interactive:true,
    requirements:{libraries:['one']},generationStatus:'ready',updatedAt:'now'}
  const snapshot=frameSnapshot(w,p,'hi')
  p.requirements.libraries.push('two')
  assert.deepEqual(snapshot.requirements.libraries,['one'])
  assert.ok(Object.isFrozen(snapshot))
  assert.ok(sameWorkspace(w,snapshot))
  assert.equal(sameWorkspace({...w,s:{workspaceDir:'dos'}},snapshot),false)
  assert.equal(sameWorkspace({...w,resetId:'second'},snapshot),false)
})
