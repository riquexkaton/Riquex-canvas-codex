import {javascriptError} from './verification/javascript.mjs'
import {acquireSharedBrowser,closeOnAbort} from './adapters/browser.mjs'
import {instrument} from './verification/observe.mjs'
import {checkMotion} from './verification/motion.mjs'
import {checkPackages} from './verification/packages.mjs'
import {checkSwiper} from './verification/swiper.mjs'
import {autoControls} from './verification/controls/automatic.mjs'
import {checkControls} from './verification/controls/explicit.mjs'
import {planFor} from './verification/plan.mjs'
import {actualFonts} from './verification/fonts.mjs'

async function checkReadability(frame,mode,plan,record){
 const still=mode==='Lienzo'
 if(still)await frame.waitForFunction(()=>document.documentElement.classList.contains('rq-canvas-frozen'),null,{polling:65})
 else await frame.waitForFunction(()=>document.readyState==='complete'&&document.timeline.currentTime>=480,null,{timeout:1600})
 const result=await frame.evaluate(target=>{
   const elements=document.querySelectorAll(target||'h1,main h2,header h2')
   if(target&&!elements.length)return 'No se encontró el objetivo de movimiento'
   for(const el of elements){
     if(!el.getClientRects().length||el.closest('[aria-hidden="true"]')){
       if(target)return 'El objetivo de movimiento está oculto'
       continue
     }
     if(!target&&el.getBoundingClientRect().top>=innerHeight)continue
     if(!el.checkVisibility({opacityProperty:true,visibilityProperty:true})){
       if(target&&elements.length===1&&el.matches('h1,h2,h3,p,main,section')&&
          !el.closest('dialog,details,[inert],[hidden],[role="tabpanel"],[aria-expanded]')&&
          getComputedStyle(el).visibility==='hidden'&&getComputedStyle(el.parentElement).visibility==='visible'&&
          !el.getAnimations().length)return {reason:'Quedó contenido invisible en la vista',hiddenTarget:target}
       return 'Quedó contenido invisible en la vista'
     }
   }
 },plan.motionTarget)
 record(result?'failed':'verified',still?'Vista estática':'Contenido visible',result?.reason??result,plan.motionTarget,
   !still&&result?.hiddenTarget?{hiddenTarget:result.hiddenTarget}:undefined)
}

const site='http://localhost/'
const wrapper='<!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts allow-forms allow-modals" srcdoc="<!doctype html>"></iframe>'
async function probe(browser,viewport,mode,content,plan,signal){
 signal?.throwIfAborted()
 const passed=[],findings=[],states={}
 function record(state,name,reason,selector,detail){
   const status=state===true?'verified':state===false?'failed':state
   states[status]=(states[status]||0)+1
   if(status==='verified'){passed.push(mode+' '+name);return}
   findings.push({category:'integration',severity:status==='failed'?'error':'warn',selector:selector||name,
     code:'verification.'+status,scope:mode,...detail,
     viewport:viewport.width+'×'+viewport.height,status,mode,check:name,message:mode+' · '+name+' · '+reason})
 }
 const standalone=mode==='HTML',still=mode==='Lienzo',reduced=mode==='Movimiento reducido'
 const reducedMotion=reduced?'reduce':'no-preference'
 const context=await browser.newContext({viewport,reducedMotion,acceptDownloads:false,serviceWorkers:'block'})
 const close=closeOnAbort(context,signal)
 try{
   signal?.throwIfAborted()
   const page=await context.newPage()
   page.setDefaultTimeout(3300)
   let blockedScript=false
   await context.route('**/*',route=>{
     if(route.request().resourceType()==='script')blockedScript=true
     return route.abort()
   })
   await context.routeWebSocket('**/*',ws=>ws.close())
   context.on('page',popup=>void popup.close().catch(()=>{}))
   page.on('dialog',d=>void d.dismiss().catch(()=>{}))
   page.on('pageerror',e=>{if(findings.length<12)record('failed','JavaScript',e.message.slice(0,110),undefined,javascriptError(e.message))})
   const source=still||reduced?content:instrument(content,plan)
   await page.route(site,r=>r.fulfill({contentType:'text/html;charset=utf-8',body:standalone?source:wrapper}),{times:1})
   await page.goto(site,{waitUntil:standalone?'domcontentloaded':'load'})
   const frame=standalone?page.mainFrame():page.frames()[1]
   if(!standalone){
     // A sandboxed iframe can start in a new process before its media override arrives.
     // Keep that frame alive so the first script sees the intended motion preference.
     await frame.waitForFunction(pref=>matchMedia('(prefers-reduced-motion: '+pref+')').matches,reducedMotion)
     await frame.setContent(source)
   }
   await frame.waitForFunction(async()=>{await document.fonts.ready;return true},null,{timeout:2400})
   if(still||reduced)await checkReadability(frame,mode,plan,record)
   else{
     if(plan.scanFonts)await actualFonts(page,frame,plan.fonts,record)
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
     const {conflicts,scriptError}=await frame.evaluate(()=>{
       const {originals,scriptError}=window.__rqTrace
       return {conflicts:Array.from(originals.keys()).filter(key=>window[key]!==originals.get(key)),scriptError}
     })
     if(blockedScript||scriptError)
       record('failed','Script externo','No se cargó sin red. Integra la dependencia solicitada con riquex_dependencies.',undefined,{code:'javascript.external.blocked'})
     for(const key of conflicts)record('failed',key,'La API global se sustituyó durante la ejecución',undefined,{code:'package.global.replaced'})
   }
 }catch(e){
   signal?.throwIfAborted()
   record('unverified','Verificación incompleta',String(e.message).split('\n')[0].slice(0,105))
 }finally{await close()}
 return {passed,findings,states}
}

export async function verifyFrame({preview,html,req,p,exported,frozen,signal}){
 signal?.throwIfAborted()
 const start=Date.now(),plan=planFor(html,req)
 const result={findings:[],passed:[],incomplete:false}
 if(!plan.active)return result
 const viewport={width:Math.round(p.width),height:Math.round(p.height)}
 const [browser,portable,still]=await Promise.all([acquireSharedBrowser(),exported(),plan.motion?frozen():null])
 const modes=[['Player',preview],['HTML',portable]]
 if(plan.motion)modes.push(['Lienzo',still],['Movimiento reducido',preview])
 const runs=await Promise.all(modes.map(([mode,content])=>probe(browser,viewport,mode,content,plan,signal)))
 signal?.throwIfAborted()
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
