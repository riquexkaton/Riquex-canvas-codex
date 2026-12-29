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
