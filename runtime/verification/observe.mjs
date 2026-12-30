import {installGalleryChecks} from './controls/gallery.mjs'

// This function runs only in isolated browser copies. Keep traces small, local and
// free of source text. The exported file and the interactive canvas are untouched.
function observe({packages,motionTarget,libraries}){
 const t=window.__rqTrace={
   calls:Object.create(null),effects:Object.create(null),animation:[],engines:[],renderers:[],lotties:[],splits:[],
   instances:[],scrolls:0,ticks:0,progress:false,moved:false,slideMotion:0,threeMotion:false,
   finite:new Map(),originals:new Map(),unobserved:new Set(),
   visible:el=>!!el?.isConnected&&el.getClientRects().length>0&&el.checkVisibility({opacityProperty:true,visibilityProperty:true})
 }
 // A sandbox policy can block a script before a network request is emitted.
 window.addEventListener('error',event=>{
   if(event.target instanceof HTMLScriptElement&&event.target.src)t.scriptError=true
 },true)
 // A style attribute can change without changing anything on screen.
 t.paintState=el=>{
   const s=getComputedStyle(el)
   return [s.display,s.visibility,s.transform,s.translate,s.rotate,s.scale,s.opacity,s.filter,s.clipPath,
     s.width,s.height,s.left,s.top,s.color,s.backgroundColor,s.borderRadius,s.fontSize,s.fill,s.stroke,
     s.strokeDashoffset,el.getAttribute('d')].join('|')
 }
 // Match results by element identity across the synchronous call and the final
 // check. A later page update can reveal or replace a node with the same selector.
 t.outputState=el=>[t.visible(el),t.paintState(el),el.innerText?.slice(0,1000),el.value].join('|')
 const snapshot=expect=>{
   const result=new Map()
   for(const el of document.querySelectorAll(expect)){
     if(result.size===16)break
     result.set(el,t.outputState(el))
   }
   return result
 }
 const targets=value=>{
   try{
     if(typeof value==='string')value=document.querySelectorAll(value)
     return (value instanceof Element?[value]:Array.from(value||[])).filter(el=>el instanceof Element).slice(0,30)
   }catch{return []}
 }
 function before(name,args,expect){
   if(name==='animejs')return targets(args[0]?.targets??args[0]).map(el=>[el,t.paintState(el)])
   if(name==='split-type')return targets(args[0]).map(el=>[el,el.textContent.replace(/\s/g,'')])
   if(expect&&!['three','matter-js','lottie-web'].includes(name))return snapshot(expect)
 }
 function after(name,key,result,args,initial,expect){
   t.calls[name]=true
   if(initial instanceof Map){
     const changed=t.effects[name]??=new WeakMap()
     for(const [el,state] of snapshot(expect)){
       if(t.visible(el)&&state!==initial.get(el))changed.set(el,state)
     }
   }
   if(name==='animejs'&&initial?.length&&result&&t.animation.length<30)t.animation.push({initial,result,time:result.currentTime||0})
   if(name==='split-type'&&initial?.length&&result&&t.splits.length<16)t.splits.push({initial,result})
   if(name==='lottie-web'&&key==='loadAnimation'&&result&&t.lotties.length<8)t.lotties.push({result,start:result.currentFrame||0})
   if(name==='matter-js'&&result?.canvas&&result.engine){
     const entry=t.engines.find(e=>e.engine===result.engine)
     if(entry)entry.canvas=result.canvas
   }
   if(name==='matter-js'&&result?.world?.bodies&&result.timing&&!t.engines.some(e=>e.engine===result)&&t.engines.length<8){
     const entry={engine:result,start:result.timing.timestamp,bodies:new Map(),moved:false}
     t.engines.push(entry)
     const check=()=>{
       for(const b of result.world.bodies.slice(0,120)){
         if(b.isStatic)continue
         const p=[b.position.x,b.position.y,b.angle]
         if(p.every(Number.isFinite)&&entry.bodies.has(b)&&p.some((n,i)=>Math.abs(n-entry.bodies.get(b)[i])>.0001))entry.moved=true
         if(entry.bodies.size<120)entry.bodies.set(b,p)
       }
     }
     // Matter emits both events even for synchronous Engine.update calls.
     window[packages.find(p=>p.name===name).global].Events.on(result,'beforeUpdate afterUpdate',check)
   }
   if(name==='three'&&result?.isWebGLRenderer&&!t.renderers.some(r=>r.renderer===result)&&t.renderers.length<4){
     const r={renderer:result,frames:0,painted:false}
     t.renderers.push(r)
     const render=result.render
     result.render=function(scene,camera,...rest){
       const out=Reflect.apply(render,this,[scene,camera,...rest])
       try{
         r.scene=scene
         r.camera=camera
         if(this.info.render.calls>0&&!this.getRenderTarget()){
           r.frames++
           // Sample immediately, before WebGL clears the drawing buffer.
           if(!r.painted&&r.frames<=8){
             const c=document.createElement('canvas')
             c.width=c.height=32
             const ctx=c.getContext('2d')
             ctx.drawImage(this.domElement,0,0,32,32)
             r.painted=new Set(new Uint32Array(ctx.getImageData(0,0,32,32).data.buffer)).size>1
           }
         }
       }catch{}
       return out
     }
   }
 }
 for(const {name,global,expect} of packages){
   if(!window[global]||['swiper','chart.js'].includes(name))continue
   const proxies=new WeakMap(),originals=new WeakMap()
   function watch(value,depth,key){
     if(value==null||!['object','function'].includes(typeof value))return value
     if(proxies.has(value))return proxies.get(value)
     function call(fn,receiver,args,ctor){
       let initial
       try{initial=before(name,args,expect)}catch{}
       const out=ctor?Reflect.construct(fn,args,ctor===proxy?fn:ctor):Reflect.apply(fn,originals.get(receiver)||receiver,args)
       try{after(name,key,out,args,initial,expect)}catch{}
       return out
     }
     const proxy=new Proxy(value,{
       apply:(fn,receiver,args)=>call(fn,receiver,args),
       construct:(fn,args,ctor)=>call(fn,null,args,ctor),
       get(obj,k){
         const member=Reflect.get(obj,k,obj)
         const d=Reflect.getOwnPropertyDescriptor(obj,k)
         if(depth>2||!d||k==='prototype'||(!d.configurable&&'value' in d&&!d.writable)){
           if(k!=='prototype'&&typeof member==='function')t.unobserved.add(name)
           return member
         }
         return watch(member,depth+1,k)
       }
     })
     proxies.set(value,proxy)
     originals.set(proxy,value)
     return proxy
   }
   try{
     const proxy=watch(window[global],0,global)
     window[global]=proxy
     if(window[global]!==proxy)t.unobserved.add(name)
   }catch{t.unobserved.add(name)}
 }
 if(window.Lenis&&libraries.includes('lenis')){
   window.Lenis=new Proxy(window.Lenis,{construct(C,args){
     const l=new C(...args)
     t.instances.push(l)
     l.on('scroll',()=>{t.scrolls++})
     return l
   }})
 }
 for(const key of [...packages.map(p=>p.global),'gsap','Lenis','ScrollTrigger']){
   if(window[key])t.originals.set(key,window[key])
 }
 const seen=new WeakMap()
 let prevScroll
 window.gsap?.ticker?.add(()=>{
   const l=t.instances[0]
   if(l&&l.scroll!==prevScroll){
     if(prevScroll!==undefined&&l.isScrolling==='smooth')t.ticks++
     prevScroll=l.scroll
   }
   for(const tween of window.gsap.globalTimeline.getChildren(true,true,false).slice(0,100)){
     for(const el of tween.targets().slice(0,60)){
       if(!(el instanceof Element)){
         if(!t.renderers.length||!tween.isActive())continue
         for(const r of t.renderers){
           const match=obj=>{
             if(!obj||![obj,obj.position,obj.rotation,obj.quaternion,obj.scale,obj.material,obj.material?.color].includes(el))return
             const now=[...obj.matrixWorld.elements,obj.material?.color?.getHex()].join()
             const prev=seen.get(obj)
             if(prev&&prev.frames<r.frames&&prev.now!==now)t.threeMotion=true
             seen.set(obj,{now,frames:r.frames})
           }
           match(r.camera)
           r.scene?.traverseVisible(match)
         }
         continue
       }
       if(!el.isConnected||!el.getClientRects().length)continue
       const css=getComputedStyle(el)
       if(css.visibility==='hidden')continue
       const now=[css.transform,css.opacity,css.filter,css.clipPath,css.width,css.height,css.color,
         css.backgroundColor,css.left,css.top,css.borderRadius,el.getAttribute('d'),el.getAttribute('transform')].join('|')
       if(seen.has(el)&&seen.get(el)!==now&&t.visible(el)){
         if(!motionTarget||el.matches(motionTarget)){
           t.moved=true
           // A short entrance with staggered children is one longer tween.
           if(!tween.scrollTrigger&&!tween.parent?.scrollTrigger&&tween.repeat()>=0&&tween.totalDuration()<=2.5&&t.finite.size<12)
             t.finite.set(tween,el)
         }
         if(el.closest('.swiper-slide-active'))t.slideMotion++
         if(el.textContent.trim()){
           t.textTween=true
           if(document.fonts.status==='loaded')t.fontMotion=true
         }
       }
       seen.set(el,now)
     }
   }
   for(const item of window.ScrollTrigger?.getAll?.()||[]){
     if(seen.has(item)&&seen.get(item)!==item.progress){
       t.progress=true
       if(l&&l.isScrolling==='smooth')t.linkedProgress=true
     }
     seen.set(item,item.progress)
   }
 })
}

export function instrument(html,plan){
 const marker='</script>'
 const start=Math.max(html.lastIndexOf('<script data-rq-kit>'),html.lastIndexOf('<script data-rq-package>'),html.lastIndexOf('<script data-rq-vendor='))
 const end=start<0?(html.match(/^(\s*(?:<!doctype[^>]*>\s*)?(?:<html\b[^>]*>\s*)?(?:<head\b[^>]*>)?)/i)?.[0].length||0):html.indexOf(marker,start)+marker.length
 const {motionTarget,libraries,packages}=plan
 const args=JSON.stringify({motionTarget,libraries,packages}).replaceAll('<','\\u003c')
 const gallery=plan.interactions?.length||plan.autoControls?';('+installGalleryChecks.toString()+')()':''
 return html.slice(0,end)+'<script>('+observe.toString()+')('+args+')'+gallery+'</script>'+html.slice(end)
}
