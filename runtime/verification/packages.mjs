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
   record(status,name+(version?'@'+version:''),failures[state]||failures[name],expect,{
     code:'package.'+state,evidence:{name,version,state}
   })
 }
}
