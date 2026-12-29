import {decideReset} from './decision.mjs'

// A reset has a specific postcondition. The caption, toast or focus may
// change while the input keeps its old value. Keep references to the same
// fields through the click, including for a delayed render.
export async function observeReset(frame,button,filters){
 const probe=await button.evaluateHandle((button,filters)=>{
   const selector=filters?'select:not([multiple])':'input[type=range]'
   const scope=button.closest('section,article,aside,dialog,[role=group]')||document.body
   let root=button.parentElement
   while(root&&root!==scope&&!root.querySelector(selector))root=root.parentElement
   if(!root)return
   const fields=[]
   for(const field of root.querySelectorAll(selector)){
     if(field.form||field.matches(':disabled,[readonly]')||field.closest('form,[inert],[aria-disabled=true]')||
        !window.__rqTrace.visible(field))continue
     if(filters){
       const first=field.options[0]
       if(!first||!/^(?:all|any|tod[ao]s?)?$/i.test(first.value)||
          !Array.from(field.options).some(o=>!o.matches(':disabled')&&o.value!==first.value))continue
       fields.push({field,value:first.value,key:'ArrowDown'})
     }else{
       // Use the browser's range clamping, rounding and implicit midpoint.
       const copy=field.cloneNode()
       copy.value=field.defaultValue
       if(Number(field.max||100)<=Number(field.min||0))continue
       fields.push({field,value:copy.value,key:copy.valueAsNumber>=Number(field.max||100)?'ArrowDown':'ArrowUp'})
     }
   }
   if(!fields.length)return
   const dirty=()=>fields.some(({field,value})=>field.value!==value)
   const connected=()=>fields.every(({field})=>field.isConnected&&window.__rqTrace.visible(field))
   const state={field:fields[0].field,key:dirty()?null:fields[0].key,dirty,connected,changedAtClick:false}
   button.addEventListener('click',()=>{
     state.changedAtClick=connected()&&dirty()
     for(const item of fields)item.changed=item.field.value!==item.value
   },{capture:true,once:true})
   state.snapshot=settled=>({
     settled,changedAtClick:state.changedAtClick,
     fields:fields.map(({field,value,changed})=>({
       changed:!!changed,connected:field.isConnected,visible:field.isConnected&&window.__rqTrace.visible(field),
       restored:field.value===value
     }))
   })
   return state
 },filters)
 try{
   const key=await probe.evaluate(s=>s?.key)
   if(key===undefined)return {fields:[],changedAtClick:false,settled:false}
   if(key){
     const field=await probe.getProperty('field')
     try{await field.asElement().press(key,{timeout:1500})}finally{await field.dispose()}
   }
   if(!await probe.evaluate(s=>s.connected()&&s.dirty()))return await probe.evaluate(s=>s.snapshot(false))
   await button.click({timeout:1500})
   if(!await probe.evaluate(s=>s.changedAtClick))return await probe.evaluate(s=>s.snapshot(false))
   // One click only. Keep the original node handles even if the app replaces the controls.
   try{
     const done=await frame.waitForFunction(s=>s.connected()&&!s.dirty(),probe,{timeout:800})
     await done.dispose()
   }catch(error){
     if(error.name!=='TimeoutError')throw error
     return await probe.evaluate(s=>s.snapshot(false))
   }
   return await probe.evaluate(s=>s.snapshot(true))
 }finally{await probe.dispose()}
}

export async function checkReset(frame,button,filters,selector,record){
 const evidence=await observeReset(frame,button,filters)
 const code=decideReset(evidence)
 if(code==='control.reset.verified'){
   record('verified',(filters?'Restablecer filtros ':'Restablecer ')+selector)
   return
 }
 record('partial',selector,'No se comprobó el restablecimiento',selector,{code,evidence})
}
