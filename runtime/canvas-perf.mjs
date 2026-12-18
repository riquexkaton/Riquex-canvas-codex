// Opt-in, repeatable panel benchmark: node runtime/canvas-perf.mjs [10 30 50 100]
// A fixed camera and in-memory transport isolate UI costs from disk and capture latency.
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {closeCaptureBrowser,detectInstalledBrowser} from '../packages/server/dist/urlExtractor.js'
import {recovery} from './recovery.mjs'
const {chromium}=createRequire(new URL('../packages/server/package.json',import.meta.url))('playwright-core')
const panel=await readFile(new URL('./canvas.html',import.meta.url),'utf8')
const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
const complex=process.argv.includes('--complex')
const sizes=process.argv.slice(2).filter(a=>a!=='--complex').map(Number)
if(complex)process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-canvas-perf-'))

// --complex 50 uses real storage, duplication, the inspector bridge and captures.
// No remote assets or user workspaces are involved.
async function dashboard(size){
 const {workspace}=await import('./core.mjs')
 const w=await workspace('complex-'+size)
 const repeat=(n,make)=>Array.from({length:n},(_,i)=>make(i)).join('')
 const chart=i=>'<svg viewBox="0 0 300 88">'+repeat(100,j=>
   '<rect x="'+j*3+'" y="'+Math.round(38+26*Math.sin(j*.12+i)+11*Math.cos(j*i))+'" width="2" height="88" fill="currentColor"/>')+'</svg>'
 const html=`<!doctype html><html lang="es"><head><style>
   body{margin:0;padding:36px;font:16px system-ui;background:#f3f5f7;color:#122841}
   header,main,article{display:flex;gap:18px;align-items:center}header{justify-content:space-between}
   button,section,article{background:white;border:0;border-radius:16px;padding:18px;box-shadow:0 4px 16px #0b22330d}
   main{display:grid;grid-template-columns:repeat(3,1fr)}section b{display:block;font-size:27px;margin:8px 0}
   svg{width:100%;color:#167261}section:nth-child(2n) svg{color:#405fb7}
   article{margin:12px 0}article span{flex:1}i{background:#daf4e8;border-radius:16px;padding:5px 10px}
   footer{display:flex;gap:2px}em{width:4px;background:#587be0;border-radius:4px;align-self:end}
   .compact article{padding:7px}button:hover{background:#c9d9ff}
   </style></head><body><header><h1>Actividad comercial</h1><button onclick="document.body.classList.toggle('compact')">Compactar filas</button></header>
   <main>${repeat(6,i=>'<section>'+['Pedidos','Visitas','Ingresos','Clientes','Envíos','Altas'][i]+'<b>'+(3621+i*317)+'</b>'+chart(i)+'</section>')}</main>
   <h2>Últimos pedidos</h2>${repeat(160,i=>'<article><strong>RQ-'+(1000+i)+'</strong><span>Pedido '+(i+1)+'</span><i>Enviado</i><footer>'+
     repeat(16,j=>'<em style="height:'+(4+(j+3)*(i+2)%24)+'px"></em>')+'</footer><b>'+(85+i)+' €</b><button>Detalles</button></article>')}
   </body></html>`
 const source=await w.save({title:'Actividad',html,interactive:true})
 const moves=[]
 for(let i=0;i<size;i++){
   const frame=i?(await w.request('api/prototypes/'+source.id+'/duplicate','POST',{title:'Actividad '+i})).data:source
   moves.push({id:frame.id,x:i%10*(source.width+100),y:Math.floor(i/10)*(source.height+100)})
 }
 assert.deepEqual((await w.request('api/positions','PATCH',{moves})).data.failed,[])
 assert.equal((await w.state()).prototypes.length,size)
 assert.equal(await w.html(moves.at(-1).id),html)
 w.focus=null
 return {w,id:source.id}
}

async function navigate(page){
 // Real wheel input. Record the duration between paints during each gesture.
 const stats={}
 await page.mouse.move(644,392)
 for(const gesture of ['zoom','pan']){
   const before=await page.evaluate(()=>window.rqView)
   await page.evaluate(()=>{
     window.intervals=[]
     let last=performance.now()
     const tick=t=>{if(t>last)window.intervals.push(t-last);last=t;window.tick=requestAnimationFrame(tick)}
     window.tick=requestAnimationFrame(tick)
   })
   if(gesture==='zoom')await page.keyboard.down('Control')
   for(let i=0;i<18;i++)await page.mouse.wheel(gesture==='pan'?72:0,gesture==='zoom'?4:0)
   if(gesture==='zoom')await page.keyboard.up('Control')
   const {view,intervals}=await page.evaluate(()=>{
     cancelAnimationFrame(window.tick)
     return {view:window.rqView,intervals:window.intervals.sort((a,b)=>a-b)}
   })
   if(gesture==='zoom')assert.ok(view.zoom<before.zoom)
   else assert.ok(view.x<before.x)
   stats[gesture+'P95ms']=Math.round(intervals[Math.floor(.95*intervals.length)])
   await page.waitForTimeout(300)
 }
 return stats
}
try{
 for(const size of sizes.length?sizes:[10,30,50,100]){
   const prototypes=Array.from({length:size},(_,i)=>({
     id:'frame-'+i,title:'Proyecto '+i,linkedConversationId:'codex',generationStatus:'ready',
     x:i%10*960,y:Math.floor(i/10)*800,width:800,height:600,interactive:true,viewport:'custom'
   }))
   const state={prototypes,comments:[],references:[],serverConversationId:'codex'}
   let previews=0,writes=0
   const mock={run:fn=>fn(),request(path,method,body){
     if(path==='api/state')return {data:state}
     if(path==='api/changes')return {revision:'fixture',data:body.revision?{}:{state,reload:[]}}
     if(path.startsWith('preview/')){
       previews++
       return {raw:'<!doctype html><body style="background:#f8f7fe;color:#30284a;font:20px system-ui"><h1>'+path.slice(8)+'</h1>'+'<p>Riquex Canvas</p>'.repeat(100)}
     }
     if(path.endsWith('/thumbnail'))return {raw:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#f8f7fe"/></svg>')}
     if(method==='PATCH'){
       writes++
       return {data:Object.assign(prototypes.find(p=>path.endsWith('/'+p.id)),body)}
     }
     return {data:{}}
   }}
   const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
   await page.addInitScript(()=>{window.rqView={x:130,y:80,zoom:.85}})
   const {w,id}=complex?await dashboard(size):{w:mock,id:'frame-0'}
   if(complex)page.on('request',req=>{
     if(!req.url().endsWith('/rpc'))return
     const {path,method}=req.postDataJSON()
     if(path.startsWith('preview/'))previews++
     if(method==='PATCH')writes++
   })
   await page.goto(await recovery(w,panel))
   const board=page.locator('iframe[data-prototype-id="'+id+'"]')
   await board.waitFor({timeout:8000})
   const elements=complex?await board.contentFrame().getByRole('heading',{name:'Actividad comercial'})
     .evaluate(()=>document.querySelectorAll('*').length):undefined
   await page.waitForTimeout(1000)
   const box=await board.boundingBox()
   const x=box.x+240,y=box.y+170
   await page.mouse.move(x,y)
   await page.mouse.down()
   const start=performance.now()
   await page.mouse.move(x+120,y+60,{steps:30})
   await page.mouse.up()
   const dragMs=Math.round(performance.now()-start)
   await page.waitForTimeout(180)
   const iframes=await page.locator('iframe[data-prototype-id]').count()
   const gestures=complex?await navigate(page):{}
   if(complex){
     await page.getByRole('button',{name:'Centrar canvas'}).click()
     await page.waitForTimeout(700)
     await page.waitForFunction(()=>[...document.querySelectorAll('.rq-board')].every(board=>
       board.querySelector('iframe')||board.querySelector('img')?.naturalWidth),null,{timeout:12000})
     gestures.overview=await page.locator('.rq-board').count()
     gestures.liveInOverview=await page.locator('iframe[data-prototype-id]').count()
     gestures.captures=w.thumbnails.size
     assert.ok(gestures.liveInOverview<=5)
   }
   console.log(JSON.stringify({size,elements,iframes,previews,dragMs,writes,...gestures}))
   assert.equal(writes,1)
   await page.close()
 }
}finally{await browser.close();await closeCaptureBrowser()}
