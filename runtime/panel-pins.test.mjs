import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {recovery} from './recovery.mjs'
import {detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'
const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
const panel=await readFile(new URL('./canvas.html',import.meta.url),'utf8')

async function setup(t,{count=1,hasTouch=false,pins=2}={}){
 const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce',hasTouch})
 page.setDefaultTimeout(5500)
 await page.addInitScript(()=>{window.rqView={x:80,y:110,zoom:.15}})
 const prototypes=Array.from({length:count},(_,i)=>({
   id:'frame-'+i,title:'Proyecto '+i,linkedConversationId:'codex',generationStatus:'ready',
   x:i%5*1400,y:Math.floor(i/5)*1040,width:1200,height:780,interactive:true,viewport:'custom'
 }))
 const base={status:'pending',linkedConversationId:'codex',body:'Comprobar',createdAt:new Date().toISOString(),replies:[]}
 const comments=Array.from({length:pins},(_,i)=>({...base,id:'pin-'+i,prototypeId:'frame-0',
   x:160+i*9,y:150,anchorType:'dom',dom:{selector:'#target'}}))
 if(pins)comments.push({...base,id:'note',anchorType:'canvas',prototypeId:null,x:2400,y:360})
 const state={prototypes,comments,references:[],serverConversationId:'codex'}
 const writes=[],previews=[]
 const mock={run:fn=>fn(),async request(path,method,body){
   if(path==='api/state')return {data:state}
   if(path==='api/changes')return {revision:'fixture',data:body.revision?{}:{state,reload:[]}}
   if(path.startsWith('preview/')){
     const id=path.slice(8)
     previews.push(id)
     if(count>1)await new Promise(r=>setTimeout(r,240))
     return {raw:'<!doctype html><body style="margin:0"><main id="target" style="height:100vh">Texto</main>'+
       '<script>window.__RQ_PROTOTYPE_ID__="'+id+'"</script><script src="../../__bridge/inspector-bridge.js"></script>'}
   }
   if(path.endsWith('/thumbnail'))return {raw:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780"/>')}
   if(path.startsWith('api/comments'))writes.push({path,method,body})
   return {data:{}}
 }}
 await page.goto(await recovery(mock,panel))
 await page.waitForFunction(n=>document.querySelectorAll('iframe[data-prototype-id]').length>=n,Math.min(count,4))
 await page.waitForTimeout(400)
 return {page,writes,previews}
}

const pin=(page,id)=>page.locator('[data-comment-pin-id="'+id+'"]')
const center=box=>({x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)})

test('Al 15 % los marcadores próximos de frame y lienzo conservan un área accesible',async t=>{
 const {page,writes}=await setup(t)
 const marker=pin(page,'pin-0'),neighbor=pin(page,'pin-1'),note=pin(page,'note')
 const a=await marker.boundingBox(),b=await neighbor.boundingBox()
 assert.ok(Math.abs(a.x-b.x)>=a.width||Math.abs(a.y-b.y)>=a.height)
 for(const control of [marker,neighbor,note]){
   const before=await control.boundingBox()
   assert.ok(before.width>=31.9&&before.height>=31.9)
   await control.focus()
   assert.ok(await control.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'))
   const {x,y}=center(before)
   await page.mouse.move(x,y)
   await page.mouse.down()
   await page.mouse.move(x-40,y+30,{steps:4})
   assert.notEqual((await control.boundingBox()).x,before.x)
   await control.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1})))
   await page.mouse.up()
   assert.deepEqual(await control.boundingBox(),before)
 }
 assert.deepEqual(writes,[])
 const {x,y}=center(a)
 await page.mouse.move(x,y)
 await page.mouse.down()
 await page.mouse.move(x-40,y+40,{steps:4})
 await page.mouse.up()
 await page.waitForTimeout(120)
 assert.equal(writes.length,1)
 assert.equal(writes[0].method,'PATCH')
 assert.equal(writes[0].body.clearDom,true)
 assert.equal(writes[0].body.anchorType,'artboard')
})

test('Cancelar un arrastre táctil real no escribe ni desplaza el comentario',async t=>{
 const {page,writes}=await setup(t,{hasTouch:true})
 const marker=pin(page,'pin-0')
 const before=await marker.boundingBox()
 assert.ok(before.width>=43.9&&before.height>=43.9)
 const {x,y}=center(before)
 const cdp=await page.context().newCDPSession(page)
 const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
 await touch('touchStart',[{x,y}])
 await touch('touchMove',[{x:x-44,y:y+40}])
 await page.waitForFunction(prev=>document.querySelector('[data-comment-pin-id="pin-0"]').getBoundingClientRect().x<prev-20,before.x)
 await touch('touchCancel',[])
 await page.waitForTimeout(150)
 assert.deepEqual(await marker.boundingBox(),before)
 assert.deepEqual(writes,[])
})

test('Doce comentarios en el mismo elemento aprovechan las filas disponibles en un frame de 1200×780',async t=>{
 const {page}=await setup(t,{pins:12})
 const markers=page.locator('.rq-board [data-comment-pin-id]')
 const boxes=await markers.evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()))
 assert.equal(boxes.length,12)
 for(const [i,a] of boxes.entries()){
   for(const b of boxes.slice(i+1))assert.ok(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom)
 }
 if(process.env.RQ_PIN_SHOT)await page.screenshot({path:process.env.RQ_PIN_SHOT})
})

test('En paneles estrechos o bajos se mantiene el foco, la forma y el contraste de la selección',async t=>{
 const {page}=await setup(t)
 const marker=pin(page,'pin-0')
 for(const [width,height] of [[380,720],[820,340]]){
   await page.setViewportSize({width,height})
   await marker.hover()
   await page.keyboard.press('Tab')
   await marker.focus()
   assert.ok(await marker.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
   await marker.press('Enter')
   await page.getByTitle('Eliminar comentario').waitFor()
   await marker.evaluate(el=>Promise.allSettled(el.getAnimations().map(a=>a.finished)))
   const info=await marker.evaluate(el=>{
     const css=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d')
     const luma=color=>{
       ctx.fillStyle=color
       ctx.fillRect(0,0,1,1)
       const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,v=>v/255)
         .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
       return .2126*r+.7152*g+.0722*b
     }
     const a=luma(css.color),b=luma(css.backgroundColor)
     return {shape:css.cornerShape,radius:css.borderRadius,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
   })
   if(info.shape)assert.match(info.shape,/^(?:squircle|superellipse\(2\))$/)
   assert.equal(info.radius,'15px')
   assert.ok(info.contrast>=4.5)
   if(process.env.RQ_PIN_SHOT)await page.screenshot({path:process.env.RQ_PIN_SHOT.replace('.png','-'+width+'.png')})
   await page.keyboard.press('Escape')
   await page.getByTitle('Eliminar comentario').waitFor({state:'hidden'})
 }
})

test('C y N conservan las miniaturas y aceptan el primer toque incluso con el documento en espera',async t=>{
 const {page,writes,previews}=await setup(t,{count:20,pins:0,hasTouch:true})
 const boards=page.locator('.rq-board')
 const input=page.getByPlaceholder('Escribe un comentario…')
 assert.equal(await boards.count(),20)
 assert.equal(previews.length,4)
 await page.keyboard.press('c')
 await page.waitForTimeout(380)
 assert.equal(previews.length,4)
 const first=page.locator('iframe[data-prototype-id="frame-0"]')
 await first.evaluate(el=>el.contentWindow.postMessage({type:'rq:pick-at',prototypeId:'otro',x:40,y:40},'*'))
 await first.contentFrame().locator('main').evaluate(()=>window.postMessage({type:'rq:pick-at',prototypeId:'frame-0',x:40,y:40},'*'))
 await page.waitForTimeout(80)
 assert.equal(await input.count(),0)
 const tap=async id=>{
   const board=page.locator('.react-flow__node[data-id="'+id+'"]')
   const {x,y}=center(await board.locator('.rq-frame-shell img').boundingBox())
   await page.touchscreen.tap(x,y)
 }
 await tap('frame-12')
 await input.fill('Primera pulsación')
 await input.press('Enter')
 await input.waitFor({state:'hidden'})
 assert.equal(writes[0].body.prototypeId,'frame-12')
 assert.equal(writes[0].body.dom.id,'target')
 assert.equal(writes[0].body.anchorType,'dom')
 await page.keyboard.press('c')
 await tap('frame-13')
 await page.keyboard.press('v')
 await page.waitForTimeout(580)
 assert.equal(await input.count(),0)
 await page.keyboard.press('n')
 await tap('frame-14')
 await input.fill('Nota libre')
 await input.press('Enter')
 await input.waitFor({state:'hidden'})
 assert.equal(writes[1].body.prototypeId,'frame-14')
 assert.equal(writes[1].body.anchorType,'artboard')
 assert.ok(previews.length<=7)
 assert.ok(await page.locator('iframe[data-prototype-id]').count()<=5)
})
