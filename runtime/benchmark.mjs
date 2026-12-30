// Opt-in integration benchmark. Resolve public preset packages before timing.
// Use a temporary workspace, never the user's frames or cloud services.
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtemp} from 'node:fs/promises'
import {ResourceStore} from './dependencies/resources.mjs'
import {submit,review} from './review.mjs'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'

process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'riquex-benchmark-'))
const {workspace}=await import('./core.mjs')
const w=await workspace('benchmark')
const saving=process.argv.includes('--save-tokens')
if(saving)await w.request('api/settings','PATCH',{saveTokens:true,reviewMode:'balanced'})
const dir=process.env.RIQUEX_BENCH_CACHE||join(process.env.RIQUEX_CODEX_DATA,'dependencies')
w.resources=new ResourceStore(dir,{request:process.argv.includes('--download')?fetch:async()=>{throw Error('Sin caché. Usa --download para resolver los paquetes de prueba')}})
const frame={id:'synthetic',width:1200,height:780,viewport:'desktop',interactive:true}
const rows=[]
async function bench(label,html,req={},options={}){
 const requirements=await w.resources.resolve(req)
 const result=await w.inspectDraft(html,{...frame,requirements},{multiDevice:true,automatic:{budget:1,width:1024,compact:true},...options})
 const {verified=0,cached=false}=result.verification||{}
 rows.push({label,ms:result.durationMs,verified,cached,errors:result.findings.length})
 if(result.findings.length)console.warn(result.findings)
 assert.deepEqual(result.findings,[])
 return result
}

// Omit both faces and overflow the viewport on purpose. A resource-only patch
// should repair the typography while leaving the layout defect visible.
async function repairTypography(fonts){
 const {packages}=await w.resources.resolve({packages:[{name:'animejs',expect:'h1'}]})
 const html='<html><head><style>h1{font:650 36px "Inter Tight",sans-serif}p{font:400 16px "Roboto Mono",monospace}</style></head><body><h1>Diseño</h1><p>Ñandú 42</p><script>anime.animate("h1",{x:40,duration:700})</script></body></html>'
 const result=r=>JSON.parse(r.content[0].text)
 const first=result(await submit(w,{html,requirements:{packages}}))
 const advance=async(r,action,args)=>result(await review(w,{id:first.id,ticket:r.ticket,action,...args}))
 const dependencies=await w.resources.resolve({fonts})
 const second=await advance(first,'patch',{dependencies:{fonts:dependencies.fonts}})
 const third=await advance(second,'patch',{patches:[{before:'h1{font:',after:'h1{width:fit-content;font:'}],region:'h1'})
 const end=await advance(third,'finish')
 assert.deepEqual([first.total,second.total,third.total],[5,1,0])
 assert.equal(second.findings[0][1],'overflow')
 assert.equal(second.verification.verified,8)
 assert.equal(end.quality,'checked')
 assert.deepEqual(end.metrics.corrections,{initial:5,resolved:5,introduced:0,pending:0})
 console.log('Revisión de fuentes y Anime.js',end.metrics.corrections)
 if(saving){
   const {id}=first
   await w.begin({action:'edit',id})
   const ctx=await w.context(id,{match:['Ñandú','anime.animate']})
   assert.ok(ctx.saveTokens&&ctx.reviewMode==='balanced')
   assert.deepEqual(ctx.missing,undefined)
   assert.equal(ctx.requirements.packages[0].name,'animejs')
   for(const font of fonts)assert.ok(ctx.requirements.fonts.some(f=>f.family===font.family&&f.weight===font.weight))
   const patch={before:'Ñandú 42',after:'Ñandú 73'}
   const edit=result(await submit(w,{id,baseVersion:ctx.baseVersion,patches:[patch],region:'p'}))
   assert.equal(edit.total,0)
   assert.ok(edit.evidence.length)
   const saved=await advance(edit,'finish')
   assert.equal(saved.quality,'checked')
   assert.equal(saved.verification.verified,end.verification.verified)
   assert.equal((await w.context(id)).html,html.replace('h1{font:','h1{width:fit-content;font:').replace(patch.before,patch.after))
   console.log('Edición con ahorro',saved.quality,saved.verification.verified)
 }
}

try{
 const landing=`<!doctype html><html><head><style>body{min-height:2200px;margin:0;font-family:Manrope}h1{color:#131313}.swiper{width:340px;height:120px}.swiper-slide{background:#ff9}@media(max-width:600px){h1{font-size:24px}}</style></head><body><h1>Una colección</h1><div class=swiper><div class=swiper-wrapper><div class=swiper-slide>Uno</div><div class=swiper-slide>Dos</div><div class=swiper-slide>Tres</div></div><button class=swiper-button-next aria-label="next"></button><div class=swiper-pagination></div></div><script>rqLenis();gsap.from('h1',{opacity:0,y:22,duration:.65});new Swiper('.swiper',{speed:220,navigation:{nextEl:'.swiper-button-next'},pagination:{el:'.swiper-pagination',clickable:true}})</script></body></html>`
 const req={packages:[{name:'swiper'}]}

 await bench('Cold','<h1>Arte</h1>')
 if(process.argv.includes('--fonts')){
   const fonts=[{family:'Roboto Mono',version:'6.0.1',source:'fontsource',weight:400,selector:'p'},
     {family:'Inter Tight',version:'6.0.1',source:'variable',weight:650,selector:'h1'}]
   const typography=await bench('WOFF2','<style>h1{font:650 36px "Inter Tight",sans-serif}p{font:400 16px "Roboto Mono",monospace}</style><h1>Diseño</h1><p>Ñandú 42</p>',{fonts})
   for(const {family,weight} of fonts)for(const mode of ['HTML','Player'])
     assert.ok(typography.checks.includes(mode+' '+family+' '+weight))
   await repairTypography(fonts)
 }
 const full=await bench('Landing',landing,req)
 for(const check of ['GSAP','Lenis','Manrope','Swiper drag','Swiper next','Swiper pagination','Lenis+Swiper','GSAP+Lenis','GSAP+fonts']){
   for(const mode of ['Player','HTML'])assert.ok(full.checks.some(x=>x.startsWith(mode+' '+check)),mode+' '+check)
 }
 const edit=await bench('CSS',landing.replace('#131313','#222222'),req)
 assert.ok(edit.verification.cached)
 const js=await bench('JS',landing.replace('duration:.65','duration:.55'),req)
 assert.ok(!js.verification.cached)
 const transitions=await bench('GSAP+Swiper',landing.replace('speed:220','on:{slideChange(){gsap.from(this.slides[this.activeIndex],{opacity:0,duration:.3})}},speed:220'),req)
 assert.ok(transitions.checks.includes('HTML GSAP+Swiper'))
 const test=(name,js,body='<h1>Arte</h1>')=>bench(name||'Chart','<!doctype html><html><head></head><body>'+body+'<script>'+js+'</script></body></html>',name?{packages:[{name}]}:{},{multiDevice:false})
 await test('animejs',"anime.animate('h1',{y:130,duration:700})")
 await test('matter-js',"const e=Matter.Engine.create(); Matter.Composite.add(e.world,Matter.Bodies.circle(5,5,10));Matter.Engine.update(e,16);Matter.Engine.update(e,16)")
 await test('three',`const s=new THREE.Scene(),c=new THREE.PerspectiveCamera(55,1,.1,10),r=new THREE.WebGLRenderer()
document.body.append(r.domElement);r.setSize(300,300);const m=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color:0xff6600}));s.add(m);c.position.z=3;gsap.to(m.rotation,{x:3,duration:1});function run(){r.render(s,c);requestAnimationFrame(run)}run()`)
 await test('lottie-web',`lottie.loadAnimation({container:document.getElementById('test'),renderer:'svg',loop:true,autoplay:true,animationData:{v:'5.7.4',fr:24,ip:0,op:60,w:100,h:100,layers:[{ty:1,sw:50,sh:50,sc:'#AB0133',ip:0,op:60,st:0,ks:{o:{k:100},r:{k:0},p:{k:[50,50,0]},a:{k:[0,0,0]},s:{k:[100,100,100]}}}]}})`,'<div id=test style="width:120px;height:120px"></div>')
 await test(null,"new Chart(document.querySelector('canvas'),{type:'bar',data:{labels:['A','B'],datasets:[{data:[1,2]}]}})",'<canvas></canvas>')
}finally{
 console.table(rows)
 await closeCaptureBrowser()
}
