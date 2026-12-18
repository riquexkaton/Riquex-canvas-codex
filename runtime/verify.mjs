import {acquireSharedBrowser} from '../packages/server/dist/urlExtractor.js'

// Instrument only the isolated checks, never the saved document or the user's player.
function observe(target,globals){
 const trace=window.__rqTrace={frames:0,moved:false,instances:[],scrolls:0,progress:false,used:Object.create(null)}
 // Count completed API calls, including nested exports such as Matter.Engine.create.
 // Never run an expression supplied by a package manifest or a prompt.
 for(const name of globals){
   const proxies=new WeakMap()
   function watch(value,depth){
     if(value==null||!['object','function'].includes(typeof value))return value
     if(proxies.has(value))return proxies.get(value)
     const proxy=new Proxy(value,{
       apply(fn,receiver,args){
         const result=Reflect.apply(fn,receiver,args)
         trace.used[name]=true
         return result
       },
       construct(fn,args,ctor){
         const instance=Reflect.construct(fn,args,ctor===proxy?fn:ctor)
         trace.used[name]=true
         return instance
       },
       get(obj,key){
         const member=Reflect.get(obj,key,obj)
         const descriptor=Reflect.getOwnPropertyDescriptor(obj,key)
         if(depth>2||!descriptor||key==='prototype'||(!descriptor.configurable&&'value' in descriptor&&!descriptor.writable))return member
         return watch(member,depth+1)
       }
     })
     proxies.set(value,proxy)
     return proxy
   }
   window[name]=watch(window[name],0)
 }
 if(window.Lenis){
   window.Lenis=new Proxy(window.Lenis,{construct(C,args){
     const l=new C(...args)
     trace.instances.push(l)
     l.on('scroll',()=>trace.scrolls++)
     return l
   }})
 }
 const seen=new WeakMap()
 window.gsap?.ticker?.add(()=>{
   for(const tween of window.gsap.globalTimeline.getChildren(true,true,false)){
     for(const el of tween.targets()){
       if(!(el instanceof Element)||target&&!el.matches(target))continue
       const style=getComputedStyle(el)
       const state=[style.opacity,style.transform,style.filter,style.clipPath,el.getAttribute('style'),el.getAttribute('transform')].join('|')
       if(seen.has(el)&&seen.get(el)!==state)trace.moved=true
       seen.set(el,state)
       trace.frames++
     }
   }
   for(const item of window.ScrollTrigger?.getAll?.()||[]){
     if(seen.has(item)&&seen.get(item)!==item.progress)trace.progress=true
     seen.set(item,item.progress)
   }
 })
}
function instrument(html,target,packages){
 const marker='</script>'
 const start=Math.max(html.lastIndexOf('<script data-rq-kit>'),html.lastIndexOf('<script data-rq-package>'))
 if(start<0)return html
 const end=html.indexOf(marker,start)+marker.length
 const value=JSON.stringify(target||'').replaceAll('<','\\u003c')
 const globals=JSON.stringify(packages.map(p=>p.global))
 return html.slice(0,end)+'<script>('+observe.toString()+')('+value+','+globals+')</script>'+html.slice(end)
}

async function checkPackages(frame,packages,record){
 await Promise.all(packages.map(async({name,version,global,expect})=>{
   const label=name+'@'+version
   try{
     await frame.waitForFunction(g=>window.__rqTrace?.used[g],global,{timeout:1200})
   }catch{
     record(false,label,'No se comprobó una llamada a '+global+' en el recorrido probado',expect)
     return
   }
   if(expect){
     try{await frame.locator('css='+expect).first().waitFor({state:'visible',timeout:900})}
     catch{record(false,label,'No apareció el resultado esperado',expect);return}
   }
   record(true,label)
 }))
}

async function actualFonts(page,frame,fonts,record){
 const samples=await frame.evaluate(fonts=>fonts.map(({family,selector,weight,style},i)=>{
   const elements=document.querySelectorAll(selector||'body,body *')
   for(const el of elements){
     if(!el.getClientRects().length||!Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))continue
     const css=getComputedStyle(el)
     if(css.fontFamily.split(',')[0].replace(/["']/g,'').trim().toLowerCase()!==family.toLowerCase())continue
     if(weight&&Number(css.fontWeight)!==weight)continue
     if(style&&css.fontStyle!==style)continue
     const faces=Array.from(document.fonts).filter(f=>f.family.replace(/["']/g,'').toLowerCase()===family.toLowerCase())
     const supported=!faces.length||faces.some(f=>{
       const [a,b=a]=f.weight.replace('normal','400').replace('bold','700').split(' ').map(Number)
       return f.status==='loaded'&&(!style||f.style===style)&&Number(css.fontWeight)>=a&&Number(css.fontWeight)<=b
     })
     el.setAttribute('data-rq-probe-'+i,'')
     return {supported,weight:css.fontWeight}
   }
   return null
 }),fonts)
 const cdp=await page.context().newCDPSession(frame).catch(()=>page.context().newCDPSession(page))
 await cdp.send('DOM.enable')
 await cdp.send('CSS.enable')
 const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true})
 const doc=frame===page.mainFrame()?root:root.children?.find(n=>n.nodeName==='HTML')?.children
   ?.find(n=>n.nodeName==='BODY')?.children?.find(n=>n.nodeName==='IFRAME')?.contentDocument??root
 const norm=s=>s.toLowerCase().replace(/\s+(?:variable|regular|thin|extra\s?light|light|medium|semi\s?bold|bold|black)$/i,'').replace(/[^\p{L}\p{N}]/gu,'')
 for(const [i,f] of fonts.entries()){
   const label=f.family+' '+(samples[i]?.weight||f.weight||'')
   if(!samples[i]){record(false,label,'No se encontró texto con la familia o peso pedidos',f.selector);continue}
   if(!doc)throw Error('No se pudo inspeccionar el iframe')
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.nodeId,selector:'[data-rq-probe-'+i+']'})
   const {fonts:used}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId})
   const ok=used.some(u=>u.glyphCount>0&&norm(f.family)&&[norm(f.family),norm(f.family)+'variable'].includes(norm(u.familyName)))
   record(ok&&samples[i].supported,label,'Fuente o peso sustituido por '+used.map(u=>u.familyName).join(', '),f.selector)
 }
 await cdp.detach()
}

async function checkMotion(page,frame,req,record){
 const scroll=req.libraries.includes('ScrollTrigger'),lenis=req.libraries.includes('lenis')
 let smooth=false
 if(lenis||scroll){
   const point=await frame.evaluate(()=>{
     const el=window.__rqTrace?.instances[0]?.options?.wrapper
     const r=el?.getBoundingClientRect?.()
     return r?[r.left+r.width/2,r.top+r.height/2]:[innerWidth/2,innerHeight/2]
   })
   await page.mouse.move(...point)
   const start=await frame.evaluate(()=>window.__rqTrace?.instances[0]?.scroll)
   await page.mouse.wheel(0,550)
   await page.waitForTimeout(420)
   smooth=await frame.evaluate(start=>{
     const t=window.__rqTrace
     return t?.instances.length===1&&t.scrolls>1&&Math.abs(t.instances[0].scroll-start)>1
   },start)
   if(scroll){
     await frame.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
     await page.waitForTimeout(140)
     await frame.evaluate(()=>window.scrollTo(0,0))
     await page.waitForTimeout(120)
   }else if(lenis)await page.mouse.wheel(0,-550)
 }
 if(req.libraries.includes('gsap'))await frame.waitForFunction(()=>window.__rqTrace?.moved,null,{timeout:950}).catch(()=>{})
 const data=await frame.evaluate(()=>{
   const t=window.__rqTrace
   return {gsap:window.gsap?.version,frames:t?.frames,moved:t?.moved,
     triggers:window.ScrollTrigger?.getAll?.().length,progress:t?.progress,
     lenis:t?.instances.length,events:t?.scrolls,position:t?.instances[0]?.scroll}
 })
 if(req.libraries.includes('gsap'))record(data.gsap&&data.frames&&data.moved,'GSAP','Sin avance visible de GSAP en el intervalo probado',req.motionTarget)
 if(lenis)record(smooth,'Lenis','Sin avance suave verificable. Instancias '+(data.lenis||0)+', eventos '+(data.events||0))
 if(scroll)record(data.triggers&&data.progress,'ScrollTrigger','No cambió el progreso al desplazar la página')
}

async function checkControls(frame,actions,record){
 for(const {selector,action,expect,visible} of actions){
   try{
     const el=frame.locator('css='+selector)
     if(['click','focus','hover'].includes(action))await el[action]({timeout:800})
     else await el.press(action,{timeout:800})
     const outcome=frame.locator('css='+expect)
     await outcome.waitFor({state:visible?'visible':'hidden',timeout:950})
     record(true,action+' '+selector)
   }catch{record(false,action+' '+selector,'No se verificó el estado de '+expect,selector)}
 }
}

export async function verifyFrame({preview,html,req,p,exported,frozen}){
 const result={findings:[],passed:[],incomplete:false}
 const motion=req.libraries.length>0||/animation\s*[:\-]|\.animate\s*\(/i.test(html)
 const controls=req.interactions||[],packages=req.packages||[]
 if(!motion&&!req.fonts.length&&!controls.length&&!packages.length)return result
 const browser=await acquireSharedBrowser()
 const viewport={width:Math.round(p.width),height:Math.round(p.height)}
 const context=await browser.newContext({viewport,acceptDownloads:false,serviceWorkers:'block'})
 const site='http://localhost/'
 await context.route('**/*',route=>route.abort())
 await context.routeWebSocket('**/*',ws=>ws.close())
 try{
   async function probe(mode,content){
     const page=await context.newPage()
     page.setDefaultTimeout(3200)
     const record=(ok,name,reason,selector)=>{
       if(ok)result.passed.push(mode+' '+name)
       else result.findings.push({category:'integration',severity:'error',selector:selector||name,
         viewport:viewport.width+'×'+viewport.height,message:mode+' · '+name+' · '+reason})
     }
     try{
       const standalone=mode==='HTML',staticView=mode==='Lienzo',reduced=mode==='Movimiento reducido'
       if(reduced)await page.emulateMedia({reducedMotion:'reduce'})
       page.on('pageerror',e=>record(false,'JavaScript',e.message.slice(0,110)))
       const source=staticView?content:instrument(content,req.motionTarget,packages)
       const wrapper='<!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts allow-forms allow-modals"></iframe>'
       await page.route(site,r=>r.fulfill({contentType:'text/html;charset=utf-8',body:standalone?source:wrapper}))
       await page.goto(site,{waitUntil:'domcontentloaded'})
       if(!standalone)await page.locator('iframe').evaluate((el,source)=>new Promise(resolve=>{
         el.onload=()=>resolve(true)
         el.srcdoc=source
       }),source)
       const frame=standalone?page.mainFrame():page.frames()[1]
       await frame.evaluate(()=>document.fonts.ready.then(()=>true))
       if(staticView||reduced){
         if(staticView)await frame.waitForFunction(()=>document.documentElement.classList.contains('rq-canvas-frozen'),null,{polling:75})
         else await page.waitForTimeout(900)
         const lost=await frame.evaluate(target=>Array.from(document.querySelectorAll(target||'h1,main h2,header h2')).filter(el=>{
           if(!el.getClientRects().length||el.getBoundingClientRect().top>=innerHeight||el.closest('[aria-hidden="true"]'))return false
           for(let n=el;n;n=n.parentElement)if(Number(getComputedStyle(n).opacity)===0)return true
           return false
         }).length,req.motionTarget)
         record(!lost,reduced?'Contenido visible':'Vista estática','Quedó contenido transparente en la vista',req.motionTarget)
         return
       }
       if(req.fonts.length)await actualFonts(page,frame,req.fonts,record)
       if(controls.length)await checkControls(frame,controls,record)
       if(req.libraries.length){
         await page.waitForTimeout(320)
         await checkMotion(page,frame,req,record)
       }
       if(packages.length)await checkPackages(frame,packages,record)
     }catch(e){
       result.incomplete=true
       record(false,'Verificación incompleta',String(e.message).split('\n')[0].slice(0,90))
       result.findings.at(-1).severity='warn'
     }finally{await page.close()}
   }
   const portable=await exported(),still=motion?await frozen():null
   await Promise.all([probe('Player',preview),probe('HTML',portable),...(motion?[probe('Lienzo',still),probe('Movimiento reducido',preview)]:[])])
 }finally{await context.close()}
 return result
}
