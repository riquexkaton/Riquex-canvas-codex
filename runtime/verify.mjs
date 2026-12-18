import {acquireSharedBrowser} from '../packages/server/dist/urlExtractor.js'
import {instrument} from './observe.mjs'
import {checkMotion,checkPackages} from './profiles.mjs'
import {checkSwiper} from './swiper.mjs'
import {autoControls,checkControls} from './controls.mjs'
import {planFor} from './verification-plan.mjs'

async function actualFonts(page,frame,fonts,record){
 const samples=await frame.evaluate(fonts=>{
   const out=[]
   const faces=Array.from(document.fonts)
   const all=document.querySelectorAll('body,body *')
   // Sample the actual weights and styles used by each family. An explicit
   // selector remains a separate contract even when its variant occurs elsewhere.
   for(const {family,selector,weight,style,auto} of fonts){
     const variants=new Set()
     const elements=selector?document.querySelectorAll(selector):all
     for(const el of elements){
       if(!el.getClientRects().length||!Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))continue
       const css=getComputedStyle(el)
       if(css.fontFamily.split(',')[0].replace(/["']/g,'').trim().toLowerCase()!==family.toLowerCase())continue
       if(weight&&Number(css.fontWeight)!==weight)continue
       if(style&&css.fontStyle!==style)continue
       const variant=css.fontWeight+' '+css.fontStyle
       if(variants.has(variant))continue
       variants.add(variant)
       const matching=faces.filter(f=>f.family.replace(/["']/g,'').toLowerCase()===family.toLowerCase())
       const supported=!matching.length||matching.some(f=>{
         const [a,b=a]=f.weight.replace('normal','400').replace('bold','700').split(' ').map(Number)
         return f.status==='loaded'&&f.style===css.fontStyle&&Number(css.fontWeight)>=a&&Number(css.fontWeight)<=b
       })
       el.setAttribute('data-rq-probe-'+out.length,'')
       out.push({family,selector,supported,weight:css.fontWeight,style:css.fontStyle})
       if(variants.size===6||weight&&style)break
     }
     if(!variants.size&&!auto)out.push({family,selector,weight,style,missing:true})
   }
   return out
 },fonts)
 if(!samples.length)return
 const cdp=await page.context().newCDPSession(frame).catch(()=>page.context().newCDPSession(page))
 await cdp.send('DOM.enable')
 await cdp.send('CSS.enable')
 const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true})
 const doc=frame===page.mainFrame()?root:root.children?.find(n=>n.nodeName==='HTML')?.children
   ?.find(n=>n.nodeName==='BODY')?.children?.find(n=>n.nodeName==='IFRAME')?.contentDocument??root
 const norm=s=>s.toLowerCase().replace(/\s+(?:variable|regular|thin|extra\s?light|light|medium|semi\s?bold|bold|black)$/i,'').replace(/[^\p{L}\p{N}]/gu,'')
 for(const [i,f] of samples.entries()){
   const label=f.family+' '+(f.weight||'')+(f.style==='italic'?' italic':'')
   if(f.missing){record(false,label,'No se encontró texto con la familia o peso pedidos',f.selector);continue}
   if(!doc)throw Error('No se pudo inspeccionar el iframe')
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.nodeId,selector:'[data-rq-probe-'+i+']'})
   const {fonts:used}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId})
   const ok=used.some(u=>u.glyphCount>0&&norm(f.family)&&[norm(f.family),norm(f.family)+'variable'].includes(norm(u.familyName)))
   record(ok&&f.supported,label,'Fuente, peso o estilo sustituido por '+used.map(u=>u.familyName).join(', '),f.selector)
 }
 await cdp.detach()
}

async function checkReadability(frame,mode,plan,record){
 const still=mode==='Lienzo'
 if(still)await frame.waitForFunction(()=>document.documentElement.classList.contains('rq-canvas-frozen'),null,{polling:65})
 else await frame.waitForFunction(()=>document.readyState==='complete'&&document.timeline.currentTime>=480,null,{timeout:1600})
 const lost=await frame.evaluate(target=>Array.from(document.querySelectorAll(target||'h1,main h2,header h2')).filter(el=>{
   if(!el.getClientRects().length||el.getBoundingClientRect().top>=innerHeight||el.closest('[aria-hidden="true"]'))return false
   for(let n=el;n;n=n.parentElement)if(Number(getComputedStyle(n).opacity)===0)return true
   return false
 }).length,plan.motionTarget)
 record(lost?'failed':'verified',still?'Vista estática':'Contenido visible','Quedó contenido transparente en la vista',plan.motionTarget)
}

const site='http://localhost/'
const wrapper='<!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts allow-forms allow-modals"></iframe>'
async function probe(browser,viewport,mode,content,plan){
 const passed=[],findings=[],states={}
 function record(state,name,reason,selector){
   const status=state===true?'verified':state===false?'failed':state
   states[status]=(states[status]||0)+1
   if(status==='verified'){passed.push(mode+' '+name);return}
   findings.push({category:'integration',severity:status==='failed'?'error':'warn',selector:selector||name,
     viewport:viewport.width+'×'+viewport.height,status,message:mode+' · '+name+' · '+reason})
 }
 const context=await browser.newContext({viewport,acceptDownloads:false,serviceWorkers:'block'})
 try{
   const standalone=mode==='HTML',still=mode==='Lienzo',reduced=mode==='Movimiento reducido'
   const page=await context.newPage()
   page.setDefaultTimeout(3300)
   await context.route('**/*',route=>route.abort())
   await context.routeWebSocket('**/*',ws=>ws.close())
   context.on('page',popup=>void popup.close().catch(()=>{}))
   page.on('dialog',d=>void d.dismiss().catch(()=>{}))
   if(reduced)await page.emulateMedia({reducedMotion:'reduce'})
   page.on('pageerror',e=>{if(findings.length<12)record('failed','JavaScript',e.message.slice(0,110))})
   const source=still||reduced?content:instrument(content,plan)
   await page.route(site,r=>r.fulfill({contentType:'text/html;charset=utf-8',body:standalone?source:wrapper}),{times:1})
   await page.goto(site,{waitUntil:'domcontentloaded'})
   if(!standalone)await page.locator('iframe').evaluate((el,source)=>new Promise(resolve=>{
     el.onload=()=>resolve(true)
     el.srcdoc=source
   }),source)
   const frame=standalone?page.mainFrame():page.frames()[1]
   await frame.evaluate(()=>document.fonts.ready.then(()=>true))
   if(still||reduced)await checkReadability(frame,mode,plan,record)
   else{
     if(plan.fonts.length)await actualFonts(page,frame,plan.fonts,record)
     if(plan.interactions.length)await checkControls(frame,plan.interactions,record)
     // Mutating probes are ordered within a page. HTML and Player have separate
     // mouse, storage, scheduler and JS state and run concurrently.
     const slider=await checkSwiper(page,frame,plan,record)
     const motion=plan.libraries.length?await checkMotion(page,frame,plan,record):null
     if(plan.combinations.includes('Lenis+Swiper')){
       const ok=motion.vertical&&slider?.horizontal
       record(ok?'verified':motion.wheelAtSlider?'failed':'partial','Lenis+Swiper','No se aislaron el arrastre horizontal y el scroll vertical')
     }
     if(plan.autoControls)await autoControls(frame,plan,record)
     await checkPackages(frame,plan.packages,record)
     const conflicts=await frame.evaluate(()=>Array.from(window.__rqTrace.originals.keys()).filter(key=>window[key]!==window.__rqTrace.originals.get(key)))
     for(const key of conflicts)record('failed',key,'La API global se sustituyó durante la ejecución')
   }
 }catch(e){
   record('unverified','Verificación incompleta',String(e.message).split('\n')[0].slice(0,105))
 }finally{await context.close()}
 return {passed,findings,states}
}

export async function verifyFrame({preview,html,req,p,exported,frozen}){
 const start=Date.now(),plan=planFor(html,req)
 const result={findings:[],passed:[],incomplete:false}
 if(!plan.active)return result
 const viewport={width:Math.round(p.width),height:Math.round(p.height)}
 const [browser,portable,still]=await Promise.all([acquireSharedBrowser(),exported(),plan.motion?frozen():null])
 const modes=[['Player',preview],['HTML',portable]]
 if(plan.motion)modes.push(['Lienzo',still],['Movimiento reducido',preview])
 const runs=await Promise.all(modes.map(([mode,content])=>probe(browser,viewport,mode,content,plan)))
 const totals={verified:0,partial:0,failed:0,unverified:0}
 for(const run of runs){
   result.findings.push(...run.findings)
   result.passed.push(...run.passed)
   for(const [key,n] of Object.entries(run.states))totals[key]+=n
 }
 result.incomplete=!!(totals.partial||totals.unverified)
 result.summary={...totals,ms:Date.now()-start}
 return result
}
