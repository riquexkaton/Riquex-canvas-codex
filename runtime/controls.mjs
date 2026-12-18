export async function checkControls(frame,actions,record){
 for(const {selector,action,expect,visible=true} of actions){
   try{
     const el=frame.locator('css='+selector)
     if(['click','focus','hover'].includes(action))await el[action]({timeout:800})
     else await el.press(action,{timeout:800})
     await frame.locator('css='+expect).waitFor({state:visible?'visible':'hidden',timeout:950})
     record('verified',action+' '+selector)
   }catch{record('failed',action+' '+selector,'No se verificó el estado de '+expect,selector)}
 }
}

// Isolated offline probes only. Never submit a form, follow a link, enter user
// data, or replay a button already covered by the explicit interaction script.
export async function autoControls(frame,plan,record){
 const items=await frame.evaluate(({actions,slider})=>{
   const skip=new Set()
   for(const {selector} of actions){
     try{for(const node of document.querySelectorAll(selector))skip.add(node)}catch{}
   }
   const t=window.__rqTrace,items=[]
   const sample=(el,kind,target)=>{
     const i=items.length
     el.setAttribute('data-rq-control',i)
     const selector=el.id?'#'+CSS.escape(el.id):el.tagName.toLowerCase()+(el.classList[0]?'.'+CSS.escape(el.classList[0]):'')
     items.push({kind,selector:selector.slice(0,75),target})
   }
   const forms=Array.from(document.forms).filter(f=>f.querySelector(':required')&&!f.noValidate)
   for(const form of forms.slice(0,2))if(t.visible(form))sample(form,'validity')
   const controls=Array.from(document.querySelectorAll('summary,button,[role="button"],[aria-expanded]')).filter(el=>
     !skip.has(el)&&t.visible(el)&&!el.form&&!el.closest('a,form,[download],[inert],[aria-disabled=true]')&&!el.disabled&&
     !el.matches('[data-rq-next],[data-rq-prev],[data-rq-pagination]')&&
     !(slider&&(el.closest('.swiper,.swiper-pagination')||/^(?:prev|next|previous|anterior|siguiente)$/i.test(el.id||el.getAttribute('aria-label')))))
   const type=el=>el.matches('summary,[aria-expanded],[aria-controls],[popovertarget]')?'toggle':'button'
   controls.sort((a,b)=>type(b).localeCompare(type(a)))
   for(const el of controls.slice(0,4))sample(el,type(el),el.getAttribute('aria-controls')||el.getAttribute('popovertarget'))
   t.controlState=el=>[window.scrollY,window.location.hash,document.body.innerText.slice(0,2500),
     ...Array.from(document.querySelectorAll('[open],[aria-pressed],[aria-selected],[aria-expanded],dialog,[role=tabpanel],.active,[hidden]')).slice(0,50)
       .map(n=>[n.id,n.hidden,n.open,n.ariaPressed,n.ariaSelected,n.ariaExpanded,n.className].join(':')),
     el.className,el.style.cssText].join('|')
   return {items,limited:controls.length>4||forms.length>2}
 },{actions:plan.interactions,slider:plan.packages.some(p=>p.name==='swiper')})
 if(items.limited)record('unverified','Controles','Muestra limitada a cuatro controles y dos formularios')
 for(const [i,{kind,selector,target}] of items.items.entries()){
   const el=frame.locator('[data-rq-control="'+i+'"]')
   try{
     if(kind==='validity'){
       const state=await el.evaluate(form=>{
         const field=Array.from(form.querySelectorAll(':required')).find(n=>n.willValidate&&n.validity.valueMissing)
         if(!field)return 'unverified'
         let rejected=false
         field.addEventListener('invalid',()=>{rejected=true},{once:true})
         return !form.checkValidity()&&rejected?'verified':'failed'
       })
       record(state,'Formulario '+selector,'Sin campo obligatorio vacío para comprobar la validación',selector)
       continue
     }
     if(!await el.isVisible()){record('unverified',selector,'Control oculto tras otra interacción',selector);continue}
     const read=()=>el.evaluate((n,id)=>{
       const t=window.__rqTrace
       const dest=id?document.getElementById(id):n.closest('details')
       return {state:t.controlState(n),expanded:n.getAttribute('aria-expanded'),open:dest?.open??(dest&&!!t.visible(dest))}
     },target)
     await el.scrollIntoViewIfNeeded({timeout:500})
     const from=await read()
     const changed=async before=>{
       await el.click({timeout:650})
       await frame.waitForFunction(({i,before,target,kind})=>{
         const t=window.__rqTrace,n=document.querySelector('[data-rq-control="'+i+'"]')
         if(!n)return kind==='button'
         const dest=target?document.getElementById(target):n.closest('details')
         if(target&&!dest)return false
         if(dest&&(dest.open??!!t.visible(dest))===before.open)return false
         if(before.expanded!=null&&n.getAttribute('aria-expanded')===before.expanded)return false
         return !!dest||t.controlState(n)!==before.state
       },{i,before,target,kind},{timeout:500})
     }
     await changed(from)
     if(kind==='toggle'){
       await changed(await read())
       const to=await read()
       if(to.open!==from.open||to.expanded!==from.expanded)throw Error()
     }
     record('verified',kind+' '+selector)
   }catch{
     record(kind==='toggle'?'failed':'partial',selector,kind==='toggle'?'No se verificó apertura y cierre':'No se observó respuesta al clic',selector)
   }
 }
}
