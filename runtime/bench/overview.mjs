// node runtime/bench/overview.mjs --pairs=10 --panels=1 20 50 100
// Each pair uses the same pages, camera, preview queues, capture format and
// readiness checks. The control forces the previous network-idle wait.
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {acquireSharedBrowser,closeCaptureBrowser,detectInstalledBrowser,workspaceThumbnail} from '../../packages/server/dist/urlExtractor.js'
import {recovery} from '../recovery.mjs'
import {ThumbnailCache,thumbnailFor} from '../preview/thumbnails.mjs'
import {dashboard} from './dashboard.mjs'
import {memoryMonitor} from './memory.mjs'

const args=process.argv.slice(2)
const number=(key,fallback)=>Number(args.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback)
const priorCache=args.includes("--prior-cache")
const pairs=number('pairs',1),panels=number('panels',1)
const sizes=args.filter(a=>!a.startsWith('--')).map(Number)
if(!sizes.length)sizes.push(20)
assert.ok(Number.isInteger(pairs)&&pairs>0&&[1,2].includes(panels)&&sizes.every(n=>[20,50,100].includes(n)))
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-overview-'))
const {chromium}=createRequire(new URL('../../packages/server/package.json',import.meta.url))('playwright-core')
const panel=await readFile(new URL('../canvas.html',import.meta.url),'utf8')
const browser=await chromium.launch({...detectInstalledBrowser(),headless:true})
const captureBrowser=await acquireSharedBrowser()
const memory=await memoryMonitor([browser,captureBrowser])
const round=n=>Math.round(n*10)/10
const median=values=>{
  if(!values.length)return null
  values.sort((a,b)=>a-b)
  const mid=Math.floor(values.length/2)
  return round(values.length%2?values[mid]:(values[mid]+values[mid-1])/2)
}

async function load({w,id},control){
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
  const timing=[],rpc=[]
  const gate=Promise.withResolvers()
  await page.exposeFunction('startCaptures',()=>gate.resolve())
  w.thumbnail=(id,full)=>thumbnailFor(w,id,full,(url,width,height,fullPage,options)=>
    workspaceThumbnail(url,width,height,fullPage,{...options,
      staticDocument:!control&&options.staticDocument,onTiming:t=>timing.push(t)}))
  const base=w.thumbnail
  w.thumbnail=async(id,full)=>{
    await gate.promise
    const start=performance.now()
    const value=await base(id,full)
    rpc.push({id,ms:performance.now()-start,bytes:Buffer.byteLength(value.raw??"")})
    return value
  }
  await page.addInitScript(()=>{window.rqView={x:130,y:80,zoom:.85}})
  await page.goto(await recovery(w,panel))
  await page.locator('iframe[data-prototype-id="'+id+'"]').contentFrame().getByRole('heading',{name:'Actividad comercial'}).waitFor()
  await page.getByRole('button',{name:'Centrar canvas'}).waitFor()
  await page.waitForTimeout(350)
  return {w,page,id,timing,rpc}
}

async function measure({page,id,timing,rpc,w},title){
  const center=page.getByRole('button',{name:'Centrar canvas'})
  await page.evaluate(({id,title})=>{
    const messages=[],delays=[],presentation=[]
    const completed=new Map()
    window.rqPreviewTiming=ms=>delays.push(ms)
    document.addEventListener('load',event=>{
      const image=event.target
      if(!(image instanceof HTMLImageElement)||!image.src.startsWith('data:image/webp'))return
      const id=image.closest('.react-flow__node')?.dataset.id
      if(completed.has(id))presentation.push(performance.now()-completed.get(id))
    },true)
    const call=window.riquex.request
    let start,first,visibleAll,stable=0,lastCount=0,editing=false,editAt
    window.riquex.request=async(path,...rest)=>{
      if(!path.endsWith('/thumbnail'))return call(path,...rest)
      const begin=performance.now()
      const response=await call(path,...rest)
      completed.set(path.split('/')[2],performance.now())
      messages.push({id:path.split('/')[2],start:begin-start,ms:performance.now()-begin})
      return response
    }
    document.addEventListener('click',()=>{
      start=performance.now()
      void window.startCaptures()
      function tick(){
        const boards=[...document.querySelectorAll('.rq-board')]
        const ready=boards.filter(b=>b.querySelector('iframe[data-revealed="true"]')||
          [...b.querySelectorAll('img[src^="data:image/webp"]')].some(el=>el.complete&&el.naturalWidth))
        const elapsed=performance.now()-start
        if(!editing&&boards.length>5){
          editing=true
          const begin=performance.now()
          call('api/prototypes/'+id,'PATCH',{title}).then(r=>{
            if(r.error)throw Error(r.error)
            editAt=performance.now()-begin
            window.dispatchEvent(new Event('rq:sync'))
          })
        }
        const visible=boards.filter(b=>{
          const r=b.getBoundingClientRect()
          return r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight
        })
        if(visible.length>4&&visible.some(b=>b.querySelector('img[src^="data:image/webp"]')?.naturalWidth))first??=elapsed
        if(visible.length>4&&visible.every(b=>ready.includes(b)))visibleAll??=elapsed
        else visibleAll=undefined
        stable=boards.length===lastCount&&ready.length===boards.length?stable+1:0
        lastCount=boards.length
        if(stable>=3&&visibleAll!=null&&first!=null&&editAt!=null&&boards.length>5){
          window.overview={visibleAll,firstMs:first,allMs:elapsed,editMs:editAt,messages,delays,presentation,boards:boards.length,
            live:document.querySelectorAll('iframe[data-prototype-id]').length}
          return
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    },{capture:true,once:true})
  },{id,title})
  await center.click()
  await page.waitForFunction(()=>!!window.overview,null,{timeout:120000})
  const {messages,delays,presentation,visibleAll,firstMs,allMs,editMs,boards,live}=await page.evaluate(()=>window.overview)
  assert.ok(live<=5)
  assert.ok(delays.length&&presentation.length, "Faltan muestras del panel")
  assert.equal((await w.frame(id)).title,title)
  const byId=new Map(rpc.map(x=>[x.id,x.ms]))
  const transfer=messages.filter(msg=>byId.has(msg.id)).map(msg=>msg.ms-byId.get(msg.id))
  const times=Object.fromEntries(['contextMs','navigationMs','readinessMs','fontsMs','captureMs']
    .map(key=>[key,median(timing.map(row=>row[key]))]))
  return {firstMs:round(firstMs),visibleMs:round(visibleAll),allMs:round(allMs),editMs:round(editMs),boards,live,
    cachedKiB:round(w.thumbnails.bytes/1024),payloadKiB:round(rpc.reduce((sum,row)=>sum+row.bytes,0)/1024),
    requests:rpc.length,renders:timing.length,fast:timing.filter(t=>t.fast).length,
    queueMs:median(delays),presentationMs:median(presentation),
    requestStartMs:median(messages.map(m=>m.start)),transferMs:median(transfer),...times}
}

try{
  for(const size of sizes){
    const projects=await Promise.all(Array.from({length:panels},(_,i)=>dashboard(size,true,'bench-'+size+'-'+i)))
    for(let pair=1;pair<=pairs;pair++){
      for(const control of pair%2?[true,false]:[false,true]){
        for(const {w} of projects){
          w.thumbnails.clear()
          w.thumbnails=new ThumbnailCache(priorCache&&control?{maxEntries:64,maxBytes:Infinity}:{})
        }
        for(const cache of ['cold','warm']){
          const pages=await Promise.all(projects.map(project=>load(project,control)))
          try{
            await memory.start()
            const label=[size,pair,control?'control':'static',cache].join('-')
            const rows=await Promise.all(pages.map((p,i)=>measure(p,label+'-'+i)))
            const peakMiB=await memory.stop()
            for(const [index,row] of rows.entries()){
              console.log(JSON.stringify({size,panels,pair,control,priorCache,cache,panel:index+1,peakMiB,...row}))
            }
          }finally{
            await Promise.all(pages.map(p=>p.page.close()))
          }
        }
      }
    }
    for(const {w} of projects)w.thumbnails.clear()
  }
}finally{
  await memory.close()
  await browser.close()
  await closeCaptureBrowser()
}
