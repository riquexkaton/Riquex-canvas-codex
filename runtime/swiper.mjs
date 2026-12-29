// Drive the actual controls. Calling slideNext() in the test would hide an
// unbound button. Keep instances in the isolated page, not in the MCP result.
export async function checkSwiper(page,frame,plan,record){
 const pkg=plan.packages.find(p=>p.name==='swiper')
 if(!pkg)return
 const label='swiper'+(pkg.version?'@'+pkg.version:'')
 await frame.waitForFunction(()=>Array.from(document.querySelectorAll('.swiper-wrapper')).some(el=>el.parentElement?.swiper?.initialized),null,{timeout:850}).catch(()=>{})
 const inventory=await frame.evaluate(({expect,global})=>{
   const t=window.__rqTrace
   t.swipers=[...new Set(Array.from(document.querySelectorAll('.swiper-wrapper')).map(el=>el.parentElement?.swiper).filter(s=>s?.initialized&&!s.destroyed))]
   const api=window[global||'Swiper']
   const ctor=typeof api==='function'?api:api?.Swiper||api?.default
   const checked=t.swipers.slice(0,3)
   const targets=expect?Array.from(document.querySelectorAll(expect)).filter(t.visible):[]
   const related=!expect||targets.some(node=>checked.some(s=>
     [s.el,s.navigation?.nextEl,s.navigation?.prevEl,s.pagination?.el].flat().some(el=>el instanceof Element&&(el.contains(node)||node.contains(el)))))
   t.slideState=(s,el)=>{
     const r=el.getBoundingClientRect(),box=s.el.getBoundingClientRect()
     return [r.left-box.left,r.top-box.top,t.outputState(el)].join('|')
   }
   return {count:t.swipers.length,available:!!api,expected:!expect||targets.length>0,related,
     instances:typeof ctor==='function'&&!!ctor.prototype&&checked.every(s=>s instanceof ctor)}
 },pkg)
 if(!inventory.available||!inventory.count||!inventory.expected){
   record('failed',label,!inventory.available?'No se cargó la API':!inventory.count?'No se inicializó el carrusel':'Falta el resultado solicitado',pkg.expect)
   return {horizontal:false}
 }
 let horizontal=false,slideMotion=false,failed=false,partial=inventory.count>3
 for(let i=0;i<Math.min(3,inventory.count);i++){
   const details=await frame.evaluate(i=>{
     const s=window.__rqTrace.swipers[i]
     const first=el=>Array.isArray(el)?el[0]:el
     const custom=key=>window.__rqTrace.swipers.length===1&&
       document.querySelector('button#'+key+',button[data-swiper-'+key+']')
     const targets={next:first(s.navigation?.nextEl)||custom('next')||null,prev:first(s.navigation?.prevEl)||custom('prev')||null}
     for(const [key,el] of Object.entries(targets))el?.setAttribute('data-rq-'+key,i)
     s.el.setAttribute('data-rq-slider',i)
     return {enabled:s.enabled,count:s.slides.length,active:s.activeIndex,locked:s.isLocked,
       speed:Number(s.params.speed)||0,horizontal:s.isHorizontal(),drag:s.allowTouchMove&&s.params.simulateTouch!==false,
       next:!!targets.next,prev:!!targets.prev,pagination:!!s.params.pagination?.clickable,
       missing:!!((s.params.navigation?.nextEl&&!s.navigation?.nextEl)||(s.params.navigation?.prevEl&&!s.navigation?.prevEl)),end:s.isEnd}
   },i)
   if(details.missing){record('failed',label,'Falta un botón de navegación configurado');failed=true}
   if(!details.enabled||details.count<2||details.locked){partial=true;continue}
   const slider=frame.locator('[data-rq-slider="'+i+'"]')
   const timeout=Math.max(600,Math.min(1650,details.speed+480))
   const settle=()=>frame.waitForFunction(i=>!window.__rqTrace.swipers[i]?.animating,i,{timeout})
   let changed=false
   const actions=details.end?['prev','next']:['next','prev']
   for(const kind of [...actions,'pagination','drag']){
     if(!details[kind])continue
     try{
       await settle()
       await slider.scrollIntoViewIfNeeded({timeout:800})
       const from=await frame.evaluate(({i,kind})=>{
         const t=window.__rqTrace,s=t.swipers[i]
         if(kind==='pagination'){
           const bullet=Array.from(s.pagination?.bullets||[]).find((el,n)=>n!==s.snapIndex&&t.visible(el))
           if(!bullet)return {missing:true}
           bullet.setAttribute('data-rq-pagination',i)
         }
         const back=s.isEnd&&!s.isBeginning
         const blocked=!s.params.loop&&!s.params.rewind&&(kind==='next'&&s.isEnd||kind==='prev'&&s.isBeginning)
         const slide=s.slides[s.activeIndex]
         t.previousSlide={slide,state:t.slideState(s,slide)}
         return {index:s.realIndex,back,rtl:s.rtlTranslate,blocked,motion:t.slideMotion,y:window.scrollY}
       },{i,kind})
       if(from.blocked)continue
       if(from.missing)throw Error()
       if(kind==='drag'){
         const box=await slider.boundingBox()
         const xAxis=details.horizontal
         const width=Math.min(box.x+box.width,page.viewportSize().width)-Math.max(box.x,0)
         const height=Math.min(box.y+box.height,page.viewportSize().height)-Math.max(box.y,0)
         const start=from.back!==Boolean(from.rtl)?0.2:0.8
         const move=f=>page.mouse.move(Math.max(0,box.x)+width*(xAxis?f:.5),Math.max(0,box.y)+height*(xAxis ? .42 : f),{steps:f===start?1:9})
         await move(start)
         await page.mouse.down()
         try{await move(1-start)}finally{await page.mouse.up()}
       }else{
         const control=frame.locator('[data-rq-'+kind+'="'+i+'"]')
         if(!await control.isVisible()){partial=true;continue}
         await control.click({timeout:850})
       }
       await frame.waitForFunction(({i,from,kind})=>{
         const t=window.__rqTrace,s=t.swipers[i],active=s.slides[s.activeIndex]
         if(s.realIndex===from.index||s.animating||!active||!t.visible(active))return false
         const {slide,state}=t.previousSlide
         if(slide.isConnected&&t.slideState(s,slide)===state)return false
         if(!s.params.loop&&!s.params.rewind&&((kind==='next'&&s.realIndex<from.index)||(kind==='prev'&&s.realIndex>from.index)))return false
         if(kind==='pagination'&&!document.querySelector('[data-rq-pagination="'+i+'"]').classList.contains(s.params.pagination.bulletActiveClass))return false
         const r=active.getBoundingClientRect(),b=s.el.getBoundingClientRect()
         return r.right>b.left&&r.left<b.right&&r.top<b.bottom&&r.bottom>b.top
       },{i,from,kind},{timeout})
       changed=true
       const result=await frame.evaluate(i=>({motion:window.__rqTrace.slideMotion,y:window.scrollY,index:window.__rqTrace.swipers[i].realIndex}),i)
       if(result.motion>from.motion)slideMotion=true
       if(kind==='drag'&&details.horizontal&&Math.abs(result.y-from.y)<4)horizontal=true
       record('verified','Swiper '+kind+' '+from.index+'→'+result.index)
     }catch{
       record('failed',label+' '+kind,'No se confirmó el cambio de diapositiva en el carrusel '+(i+1),'.swiper-wrapper')
       failed=true
     }
   }
   if(!changed)partial=true
 }
 if(!failed){
   if(!inventory.instances)record('partial',label,'No se pudo vincular el carrusel con la API solicitada',pkg.expect)
   else if(!inventory.related)record('partial',label,'El selector no corresponde a un carrusel comprobado',pkg.expect)
   else record(partial?'partial':'verified',label,'Faltó una transición observable en algún carrusel o control')
 }
 if(plan.combinations.includes('GSAP+Swiper'))record(slideMotion?'verified':'partial','GSAP+Swiper','No se observó animación GSAP en la diapositiva activada')
 return {horizontal}
}
