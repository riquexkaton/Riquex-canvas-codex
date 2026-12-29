// One evaluation per sample for all independent effects. No page-supplied test
// code crosses the browser boundary, only a limited set of verdicts.
function effects(specs){
 const t=window.__rqTrace
 const visible=t.visible
 const hasPixels=(canvas,contrast=false)=>{
   const sample=document.createElement('canvas')
   sample.width=sample.height=48
   const ctx=sample.getContext('2d')
   ctx.drawImage(canvas,0,0,48,48)
   const pixels=new Uint32Array(ctx.getImageData(0,0,48,48).data.buffer)
   return contrast?pixels.some(p=>p!==pixels[0]):pixels.some(p=>p!==0)
 }
 return specs.map(({name,global,expect})=>{
   try{
     const api=window[global]
     if(!api)return 'missing'
     if(name!=='chart.js'&&!t.calls[name]&&(!t.originals.has(global)||t.unobserved.has(name)))return 'unknown'
     const wanted=expect?Array.from(document.querySelectorAll(expect)).filter(visible):[]
     let observed=false
     const matches=el=>{
       observed=true
       return !expect||wanted.some(node=>node.contains(el))
     }
     let ok=false
     switch(name){
       case 'chart.js':{
         const charts=Object.values(api.instances||{})
         if(!charts.length)return 'unused'
         ok=charts.every(chart=>{
           const c=chart.canvas
           if(!visible(c)||!c.width||!c.height)return false
           const data=chart.getSortedVisibleDatasetMetas()
           if(!data.some(m=>m.data.some((pt,i)=>!pt.skip&&chart.data.datasets[m.index]?.data[i]!=null&&
             Number.isFinite(pt.x)&&Number.isFinite(pt.y))))return false
           return hasPixels(c,true)
         })&&charts.some(chart=>matches(chart.canvas))
         break
       }
       case 'three':
         ok=t.renderers.some(r=>r.frames>0&&r.painted&&visible(r.renderer.domElement)&&matches(r.renderer.domElement))
         break
       case 'animejs':
         ok=t.animation.some(({result,time,initial})=>(Number.isFinite(result.currentTime)&&result.currentTime!==time||result.completed===true)&&
           initial.some(([el,before])=>visible(el)&&t.paintState(el)!==before&&matches(el)))
         break
       case 'matter-js':
         ok=t.engines.some(({engine,start,moved,canvas})=>{
           if(!moved||!(engine.timing.timestamp>start))return false
           observed=true
           return !expect||visible(canvas)&&hasPixels(canvas)&&matches(canvas)
         })
         break
       case 'split-type':
         ok=t.splits.some(({result,initial})=>{
           const parts=[result.chars,result.words,result.lines].flat().filter(visible)
           return initial.every(([el,text])=>text&&visible(el)&&el.textContent.replace(/\s/g,'')===text&&parts.some(child=>el.contains(child)))&&
             parts.some(matches)
         })
         break
       case 'lottie-web':
         ok=t.lotties.some(({result,start})=>{
           if(!result.isLoaded||!Number.isFinite(result.currentFrame)||result.currentFrame===start)return false
           const output=result.wrapper?.querySelector('svg,canvas')
           if(!visible(output))return false
           if(output.localName==='canvas')return hasPixels(output)&&matches(output)
           return Array.from(output.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,image,text')).some(el=>
             visible(el)&&matches(el))
         })
         break
       default:
         if(!t.calls[name])return 'unused'
         if(!expect)return 'partial'
         if(!wanted.length)return 'expect'
         return wanted.some(el=>t.effects[name]?.get(el)===t.outputState(el))?'ok':'static'
     }
     if(!ok&&!t.calls[name]&&name!=='chart.js')return 'unused'
     if(expect&&!wanted.length)return 'expect'
     if(observed&&!ok)return 'unrelated'
     return ok?'ok':'effect'
   }catch{return 'unknown'}
 })
}

const failures={
 missing:'No se cargó la API',unused:'No se observó una llamada o instancia',expect:'No apareció el resultado solicitado',
 partial:'API usada, falta una prueba del resultado',static:'No se confirmó un cambio de la llamada en el resultado visible',
 unrelated:'Se observó actividad de la librería fuera del resultado solicitado',
 unknown:'No se pudo observar el resultado',three:'Sin escena visible con píxeles dibujados',
 animejs:'No se observó avance sobre un elemento visible','matter-js':'No avanzaron el tiempo físico y los cuerpos',
 'chart.js':'No hay datos visibles dibujados','split-type':'No se conservó el texto en fragmentos visibles',
 'lottie-web':'No avanzaron los fotogramas visibles'
}

export async function checkPackages(frame,packages,record){
 const specs=packages.filter(p=>p.name!=='swiper')
 if(!specs.length)return
 let results=await frame.evaluate(effects,specs)
 const end=Date.now()+950
 while(results.some(r=>['effect','unused','expect','static'].includes(r))&&Date.now()<end){
   await frame.page().waitForTimeout(65)
   results=await frame.evaluate(effects,specs)
 }
 for(const [i,{name,version,expect}] of specs.entries()){
   const state=results[i]
   const status=['partial','static','unrelated'].includes(state)?'partial':state==='unknown'?'unverified':state==='ok'?'verified':'failed'
   record(status,name+(version?'@'+version:''),failures[state]||failures[name],expect)
 }
}

export async function checkMotion(page,frame,plan,record){
 const has=name=>plan.libraries.includes(name)
 const pair=name=>plan.combinations.includes(name)
 let smooth=false,hasRange=false,wheelAtSlider=false,keptSlide=false
 if(has('lenis')||has('ScrollTrigger')){
   // Wait for layout and the first painted iframe before dispatching wheel input.
   await frame.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))
   const info=await frame.evaluate(()=>{
     const t=window.__rqTrace,l=t.instances[0],box=l?.options?.wrapper
     const r=box?.getBoundingClientRect?.()
     const slide=t.swipers?.[0]
     const rect=slide?.el.getBoundingClientRect()
     const over=rect&&rect.top>=0&&rect.bottom<=innerHeight&&rect.left<innerWidth&&rect.right>0
     return {point:over?[Math.max(1,Math.min(innerWidth-1,rect.x+rect.width/2)),rect.y+rect.height/2]:
       r?[r.x+r.width/2,r.y+r.height/2]:[innerWidth/2,innerHeight/2],
       slide:over?slide.realIndex:null,events:t.scrolls,start:l?.actualScroll,range:l?.limit??(document.documentElement.scrollHeight-innerHeight)}
   })
   hasRange=info.range>1
   wheelAtSlider=info.slide!==null
   if(hasRange){
     await page.mouse.move(...info.point)
     const delta=info.start>=info.range-2?-520:520
     await page.mouse.wheel(0,delta)
     if(has('lenis')){
       const received=await frame.waitForFunction(events=>window.__rqTrace.scrolls>events,info.events,{timeout:240}).then(()=>true,()=>false)
       if(!received)await page.mouse.wheel(0,delta)
       smooth=await frame.waitForFunction(({events,start})=>{
         const t=window.__rqTrace,l=t.instances[0]
         return t.instances.length===1&&t.scrolls-events>=2&&Math.abs(l.actualScroll-start)>1&&l.isScrolling==='smooth'
       },info,{timeout:750}).then(()=>true,()=>false)
       if(smooth&&pair('GSAP+Lenis'))await frame.waitForFunction(()=>window.__rqTrace.ticks>=2,null,{timeout:350}).catch(()=>{})
       keptSlide=await frame.evaluate(i=>window.__rqTrace.swipers?.[0]?.realIndex===i,info.slide)
     }
     if(has('ScrollTrigger')){
       await frame.waitForFunction(()=>window.__rqTrace.progress,null,{timeout:270}).catch(()=>{})
       if(!await frame.evaluate(()=>window.__rqTrace.progress)){
         // Try a distant section with a real wheel event first.
         await page.mouse.wheel(0,Math.min(info.range,30000))
         await frame.waitForFunction(()=>window.__rqTrace.progress,null,{timeout:520}).catch(()=>{})
         if(!await frame.evaluate(()=>window.__rqTrace.progress)){
           await frame.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
           await frame.waitForFunction(()=>window.__rqTrace.progress,null,{timeout:230}).catch(()=>{})
         }
       }
     }
     await frame.evaluate(()=>{
       const l=window.__rqTrace.instances[0]
       if(l)l.scrollTo(0,{immediate:true,force:true})
       else window.scrollTo(0,0)
     })
   }
 }
 if(has('gsap')){
   const finished=()=>{
     const t=window.__rqTrace
     return (t.moved||t.threeMotion)&&Array.from(t.finite.keys()).every(tween=>tween.totalProgress()>=1)
   }
   const done=await frame.waitForFunction(finished,null,{timeout:1450}).then(()=>true,()=>false)
   // Give an observed entrance time to expose its controls before hover/click.
   // A missing, paused or interrupted tween does not buy an extra interval.
   if(!done&&await frame.evaluate(()=>Array.from(window.__rqTrace.finite.keys()).some(t=>t.isActive()&&t.totalProgress()<1)))
     await frame.waitForFunction(finished,null,{timeout:1500}).catch(()=>{})
 }
 const data=await frame.evaluate(target=>{
   const t=window.__rqTrace
   const nodes=target&&window.gsap?document.querySelectorAll(target):[]
   const node=nodes.length===1?nodes[0]:null
   const idle=!!node&&node.matches('h1,h2,h3,p')&&t.visible(node)&&!node.getAnimations().length&&
     !node.closest('[aria-hidden="true"],[inert],dialog,details')&&getComputedStyle(node).transform==='none'&&
     !window.gsap.globalTimeline?.getChildren().length
   return {idle,gsap:window.gsap?.version,moved:t.moved,progress:t.progress,triggers:window.ScrollTrigger?.getAll?.().length,
     linked:t.linkedProgress,lenis:t.instances.length,ticks:t.ticks,three:t.threeMotion,text:t.textTween,font:t.fontMotion,
     ended:Array.from(t.finite.keys()).every(tw=>tw.totalProgress()>=1),
     hidden:Array.from(t.finite.values()).some(el=>el.isConnected&&!t.visible(el)&&el.matches('h1,main,header')),
     loaded:document.fonts.status==='loaded',pending:window.gsap?.globalTimeline?.getChildren(true,true,false).some(tw=>
       tw.repeat()>=0&&!tw.paused()&&!tw.scrollTrigger&&tw.targets().some(el=>el instanceof Element)&&tw.totalProgress()<1)}
 },plan.motionTarget)
 if(has('gsap')){
   const moved=data.gsap&&(data.moved||data.three)
   const status=data.hidden?'failed':moved?(data.ended?'verified':'partial'):data.pending?'unverified':'failed'
   record(status,'GSAP',data.hidden?'Contenido principal oculto al finalizar':data.pending||!data.ended?'Animación pendiente fuera del intervalo':'Sin avance visible de GSAP',plan.motionTarget,
     data.idle&&data.gsap&&!data.hidden&&!data.pending&&!moved?{idleTarget:plan.motionTarget}:undefined)
 }
 if(has('lenis'))record(smooth?'verified':'failed','Lenis',!hasRange?'Sin recorrido vertical disponible':'No hubo desplazamiento progresivo. Instancias '+data.lenis)
 if(has('ScrollTrigger'))record(data.triggers&&data.progress?'verified':'failed','ScrollTrigger','No cambió el progreso al desplazar la página')
 if(pair('GSAP+Lenis'))record(data.ticks>=2&&smooth?'verified':'partial','GSAP+Lenis','No se confirmó el avance de Lenis en dos ciclos de GSAP')
 if(pair('Lenis+ScrollTrigger'))record(data.linked&&smooth?'verified':'partial','Lenis+ScrollTrigger','No cambió el progreso durante el scroll suave')
 if(pair('Three+GSAP'))record(data.three?'verified':'partial','Three+GSAP','No se relacionó el cambio de escena con un tween')
 if(pair('GSAP+fonts'))record(data.loaded&&(!data.text||data.font)&&(data.moved||data.three)?'verified':'partial','GSAP+fonts','No se observó movimiento con fuentes listas')
 return {wheelAtSlider,vertical:smooth&&keptSlide}
}
