import {setTimeout as delay} from 'node:timers/promises'

// Watch the exact button and destination across one real click. A failed
// click, an unrelated timer, or an unchanged visible element is insufficient.
async function watchDisclosure(frame,selector,target){
 if(![selector,target].every(s=>/^#[a-z_][\w-]{0,70}$/i.test(s)))return
 return frame.evaluate(({selector,target})=>{
   const buttons=document.querySelectorAll(selector),panels=document.querySelectorAll(target)
   if(buttons.length!==1||panels.length!==1)return false
   const button=buttons[0],panel=panels[0]
   if(!(button instanceof HTMLButtonElement)||button.form||button.disabled||
      button.closest('a,form,[form],[download],[inert],[aria-disabled=true],[popovertarget],[commandfor]')||
      !panel.matches('aside,div,section,nav,article,dialog,ul,menu,p,span,output')||
      panel.closest('[inert],[aria-hidden=true],template,[popover],details,[role=tabpanel]')||
      !panel.textContent.trim()||panel.contains(button)||button.contains(panel))return false
   const dialog=panel.matches('dialog')
   const expanded=button.getAttribute('aria-expanded'),controls=button.getAttribute('aria-controls')
   if(controls!==null&&controls!==panel.id||expanded!==null&&expanded!=='false'||
      !(dialog?!panel.open&&!panel.hidden:panel.getAttribute('hidden')==='')||
      getComputedStyle(panel).display!=='none')return false
   window.__rqTrace.disclosure=()=>{
     if(!button.isConnected||!panel.isConnected||button.getAttribute('aria-controls')!==controls||
        panel.getAnimations().length||panel.closest('[inert],[aria-hidden=true]'))return
     const style=getComputedStyle(panel)
     if(style.animationName!=='none'||style.transitionDuration!=='0s')return
     if(dialog?panel.open:!panel.hidden){
       const box=panel.getBoundingClientRect()
       if(style.opacity==='0'&&style.visibility==='visible'&&box.width&&box.height)
         return {target,kind:'opacity'}
     }else if(!dialog&&style.opacity==='1'&&style.visibility==='visible'){
       if(controls===panel.id&&expanded==='false'&&button.getAttribute('aria-expanded')==='true')
         return {target,kind:'sync'}
       if(button.onclick===null&&button.getAttribute('aria-expanded')===expanded)
         return {target,kind:'disclose'}
     }
   }
   return true
 },{selector,target}).catch(()=>false)
}

async function observed(frame,watched){
 if(!watched)return
 const disclosure=await frame.evaluate(()=>window.__rqTrace.disclosure()).catch(()=>undefined)
 if(disclosure)return {disclosure}
}

// Compare the requested result only. A click can focus the button or trigger a
// hover style even if its handler does nothing. Neither proves a click worked.
function resultState(target,action){
 return target.evaluateAll((nodes,action)=>{
   if(nodes.length>1)throw Error('Resultado ambiguo')
   const el=nodes[0]
   // Playwright considers a transparent box visible. Check the whole opacity
   // chain as well, so a fade works in either direction.
   if(!window.__rqTrace.visible(el))return null
   const box=el.getBoundingClientRect()
   if(!box.width||!box.height)return null
   const attrs=['aria-pressed','aria-expanded','aria-selected','aria-checked','aria-current',
     'aria-disabled','aria-invalid','aria-valuenow','aria-label','data-state','src']
   const inView=box.top<innerHeight&&box.bottom>0&&box.left<innerWidth&&box.right>0
   const value=JSON.stringify([el.innerText,el.value,el.checked,el.open,el.disabled,
     (action==='focus'||action==='Tab')&&el.matches(':focus'),action==='hover'&&el.matches(':hover'),
     ...attrs.map(name=>el.getAttribute(name))])
   return {inView,value}
 },action)
}

async function resultChanged(target,action,before,visible){
 const already=Boolean(before)===visible
 const deadline=Date.now()+(already?600:950)
 let current
 do{
   current=await resultState(target,action)
   if(Boolean(current)===visible){
     if(!already)return true
     if(!visible)return false
     if(current.value!==before.value||(!before.inView&&current.inView))return true
   }
   await delay(50)
 }while(Date.now()<deadline)
 if(Boolean(current)!==visible)throw Error('Estado esperado no alcanzado')
 return false
}

// An earlier disclosure can overlap the next independent trigger. Only
// dismiss a menu opened by a verified step, and never when the next step
// needs its contents. No forced clicks or direct edits to the tested DOM.
async function closeMenu(frame,{selector,expect},next){
 const trigger=frame.locator('css='+selector)
 try{
   const safe=await trigger.evaluate((button,{expect,next})=>{
     const panels=document.querySelectorAll(expect),panel=panels[0]
     if(panels.length!==1||button.getAttribute('aria-expanded')!=='true'||button.form||
        button.closest('form,a,[download]')||!window.__rqTrace.visible(panel)||
        !panel.querySelector('button,[role=menuitem],[role=option]')||
        !['absolute','fixed'].includes(getComputedStyle(panel).position))return false
     if(!next)return true
     const control=document.querySelector(next.selector),target=document.querySelector(next.expect)
     if(!control||control===button||panel.contains(control)||panel.contains(target))return false
     const r=control.getBoundingClientRect()
     const x=(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2
     const y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2
     return panel.contains(document.elementFromPoint(x,y))
   },{expect,next},{timeout:300})
   if(!safe)return false
   await trigger.click({timeout:500})
   await frame.waitForFunction(({selector,expect})=>document.querySelector(selector)?.getAttribute('aria-expanded')==='false'&&
     !window.__rqTrace.visible(document.querySelector(expect)),{selector,expect},{timeout:400})
   return true
 }catch{return false}
}

export async function checkControls(frame,actions,record){
 const menus=[]
 for(const {selector,action,expect,visible=true} of actions){
   let watched
   try{
     const el=frame.locator('css='+selector)
     const target=frame.locator('css='+expect)
     if(['click','hover'].includes(action)&&!await el.evaluate(n=>window.__rqTrace.visible(n),null,{timeout:650}))
       throw Error('Control invisible')
     // Establish the baseline after scrolling and moving the pointer. A
     // hover-only menu must not prove that its click handler works.
     if(action==='click'){
       try{await el.hover({timeout:650})}catch(error){
         let dismissed=false
         for(const menu of menus)if(await closeMenu(frame,menu,{selector,expect})){dismissed=true;break}
         if(!dismissed)throw error
         await el.hover({timeout:650})
       }
     }
     const before=await resultState(target,action)
     const closed=action==='click'&&visible&&!before&&await el.getAttribute('aria-expanded')==='false'
     const candidate=action==='click'&&visible&&!before&&await watchDisclosure(frame,selector,expect)
     if(['click','focus','hover'].includes(action))await el[action]({timeout:800})
     else await el.press(action,{timeout:800})
     watched=candidate
     if(!await resultChanged(target,action,before,visible)){
       record('partial',action+' '+selector,'El estado de '+expect+' ya se cumplía y no se observó un cambio',selector)
     }else{
       if(closed)menus.unshift({selector,expect})
       record('verified',action+' '+selector)
     }
   }catch{record('failed',action+' '+selector,'No se verificó el estado de '+expect,selector,await observed(frame,watched))}
 }
 // End the explicit scenario before sampling unrelated controls. Otherwise
 // menu options that appeared during the scenario block the next probes.
 for(const menu of menus)await closeMenu(frame,menu)
}

// A button being designed can be the *output* of an editor. Require a labelled
// preview and two independent, reversible bindings. A selector or matching
// caption alone must never exempt an inert action from the click probe.
function editablePreview(button){
 const t=window.__rqTrace
 if(!(button instanceof HTMLButtonElement)||button.onclick||button.form||
    button.matches('[onclick],[aria-pressed],[aria-haspopup],[aria-controls],[commandfor],[popovertarget],[form],[formaction]'))return false
 const stage=button.closest('.preview,[data-preview],[aria-label],[aria-labelledby]')
 if(!stage||stage===button)return false
 const title=/^(?:vista previa|(?:live )?preview)(?: del bot[oó]n| button)?$/i
 const heading=stage.parentElement?.querySelector('h1,h2,h3,h4,[role=heading]')
 if(!title.test(stage.getAttribute('aria-label')?.trim()||'')&&
    !(t.visible(heading)&&title.test(heading.innerText.trim())))return false
 const root=button.closest('main,[role=main]')||document.body
 const fields=Array.from(root.querySelectorAll('input[type=text],input[type=range]')).filter(n=>
   !n.form&&!n.closest('form,[form],[inert],[aria-disabled=true]')&&!n.matches(':disabled,[readonly]')&&
   n.hasAttribute('value')&&n.defaultValue===n.value&&t.visible(n)&&Array.from(n.labels||[]).some(t.visible))
 const captions=fields.filter(n=>n.type==='text'&&n.value.trim()&&n.value===button.innerText.trim())
 if(captions.length!==1)return false
 const [caption]=captions
 const sliders=fields.filter(n=>n.type==='range').slice(0,4)
 if(!sliders.length)return false
 const change=(field,alter,read)=>{
   const original=field.value,initial=read()
   let changed=false
   try{
     alter()
     if(field.value===original)return false
     field.dispatchEvent(new Event('input',{bubbles:true}))
     changed=t.visible(button)&&read()!==initial&&(field!==caption||read()===field.value)
   }finally{
     field.value=original
     field.dispatchEvent(new Event('input',{bubbles:true}))
   }
   return changed&&field.value===original&&t.visible(button)&&read()===initial
 }
 const style=()=>{
   const s=getComputedStyle(button)
   return [s.borderRadius,s.padding,s.fontSize,s.letterSpacing,s.borderWidth,s.fontWeight].join('|')
 }
 const text=()=>button.innerText.trim()
 return change(caption,()=>{caption.value=caption.value==='A'?'B':'A'},text)&&
   sliders.some(n=>n.step!=='any'&&change(n,()=>n.valueAsNumber>=Number(n.max||100)?n.stepDown():n.stepUp(),style))&&
   text()===caption.value
}

// A reset has a specific postcondition. The caption, toast or focus may
// change while the input keeps its old value. Keep references to the same
// fields through the click, including for a delayed render.
async function checkReset(frame,button,filters){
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
   button.addEventListener('click',()=>{state.changedAtClick=connected()&&dirty()},{capture:true,once:true})
   return state
 },filters)
 try{
   const key=await probe.evaluate(s=>s?.key)
   if(key===undefined)return false
   if(key){
     const field=await probe.getProperty('field')
     try{await field.asElement().press(key,{timeout:1500})}finally{await field.dispose()}
   }
   if(!await probe.evaluate(s=>s.connected()&&s.dirty()))return false
   await button.click({timeout:1500})
   if(!await probe.evaluate(s=>s.changedAtClick))return false
   const done=await frame.waitForFunction(s=>s.connected()&&!s.dirty(),probe,{timeout:800})
   await done.dispose()
   return true
 }finally{await probe.dispose()}
}

const controlLimit=32
const formLimit=2
// Isolated offline probes only. Never submit a form, follow a link, enter user
// data, or replay a button already covered by the explicit interaction script.
export async function autoControls(frame,plan,record){
 const items=await frame.evaluate(({actions,slider,controlLimit,formLimit})=>{
   const skip=new Set()
   for(const {selector} of actions){
     try{for(const node of document.querySelectorAll(selector))skip.add(node)}catch{}
   }
   const t=window.__rqTrace,items=[],panels=new WeakMap(),keys=new Map()
   const options='button,[role=button],[role=menuitem],[role=option],[role=radio]'
   const eligible=el=>!skip.has(el)&&t.visible(el)&&!el.form&&!el.closest('a,form,[download],[inert],[aria-disabled=true]')&&!el.disabled&&
     !el.matches('[data-rq-next],[data-rq-prev],[data-rq-pagination]')&&
     !(slider&&(el.closest('.swiper,.swiper-pagination')||/^(?:prev|next|previous|anterior|siguiente)$/i.test(el.id||el.getAttribute('aria-label'))))
   // A list can rebuild all its buttons on every click. Re-identify only
   // the same unambiguous item in the original live container. Neither the
   // row index nor a repeated caption is proof of identity.
   const remember=(el,i)=>{
     if(!(el instanceof HTMLButtonElement))return
     const root=el.parentElement?.closest('[id],section,nav,main,body')
     if(!root)return
     const label=el.getAttribute('aria-label'),text=el.textContent.trim()
     const target=el.getAttribute('aria-controls'),toggle=el.getAttribute('popovertarget')
     for(const {name,value} of el.attributes){
       if(name!=='id'&&!/^data-(?!rq-|state$|active$|selected$)[\w-]+$/.test(name)||!/^[\w.-]{1,80}$/.test(value))continue
       const matches=()=>Array.from(root.querySelectorAll('button')).filter(n=>n.getAttribute(name)===value)
       if(matches().length!==1)continue
       keys.set(i,()=>{
         if(!root.isConnected)return
         const found=matches()
         if(found.length!==1)return
         const n=found[0]
         if(!n.hasAttribute('data-rq-control')&&eligible(n)&&n.getAttribute('aria-label')===label&&n.textContent.trim()===text&&
            n.getAttribute('aria-controls')===target&&n.getAttribute('popovertarget')===toggle)return n
       })
       break
     }
   }
   t.findControl=i=>{
     const current=document.querySelector('[data-rq-control="'+i+'"]')
     if(current)return current
     const replacement=keys.get(i)?.()
     if(replacement)replacement.setAttribute('data-rq-control',i)
     return replacement
   }
   const sample=(el,kind,target)=>{
     const i=items.length
     remember(el,i)
     el.setAttribute('data-rq-control',i)
     let selector=el.id?'#'+CSS.escape(el.id):el.tagName.toLowerCase()+(el.classList[0]?'.'+CSS.escape(el.classList[0]):'')
     if(document.querySelectorAll(selector).length>1){
       let path=''
       for(let node=el;node?.parentElement;node=node.parentElement){
         const index=Array.from(node.parentElement.children).indexOf(node)+1
         path=node.localName+':nth-child('+index+')'+(path?'>'+path:'')
         const prefix=node.parentElement.id?'#'+CSS.escape(node.parentElement.id)+'>':''
         const candidate=prefix+path
         if(candidate.length>75)break
         selector=candidate
         if(document.querySelectorAll(selector).length===1)break
       }
     }
     // A reset button may start with every setting at its default. Exercise
     // one local numeric slider last, after the other controls were sampled.
     const label=(el.getAttribute('aria-label')||el.innerText||'').trim()
     const filters=kind==='button'&&/^(?:(?:limpiar|borrar|restablecer) filtros|(?:clear|reset) filters)$/i.test(label)
     const reset=filters||kind==='button'&&/^(?:restablecer|reiniciar|reset|restore defaults)(?: valores| ajustes| settings)?$/i.test(label)
     const preview=kind==='button'&&!!el.closest('.preview,[data-preview],[aria-label],[aria-labelledby]')
     items.push({kind,selector:selector.slice(0,75),target,reset,filters,preview,i})
     // A palette can contain only swatches, with no visible text. Require
     // one local disclosure and one options container, even across an input.
     if(!target&&kind==='toggle'&&el.hasAttribute('aria-expanded')){
       const siblings=Array.from(el.parentElement.children)
       const menus=siblings.filter(s=>s!==el&&s.querySelector(options)&&
         (s.hidden||s.matches('[role=menu],[role=listbox],.menu,.palette')))
       if(menus.length===1&&siblings.filter(s=>s.hasAttribute('aria-expanded')).length===1)
         panels.set(el,menus[0])
     }
   }
   const forms=Array.from(document.forms).filter(f=>f.querySelector(':required')&&!f.noValidate)
   for(const form of forms.slice(0,formLimit))if(t.visible(form))sample(form,'validity')
   const controls=Array.from(document.querySelectorAll('summary,button,[role="button"],[aria-expanded]')).filter(eligible)
   const type=el=>el.matches('summary,[aria-expanded],[aria-controls],[popovertarget]')?'toggle':'button'
   controls.sort((a,b)=>type(b).localeCompare(type(a)))
   const selected=controls.slice(0,controlLimit)
   // Exercise an exclusive choice from another state. Keep the sample and
   // the relative order of unrelated controls intact.
   for(const el of selected.slice()){
     const active=n=>n.getAttribute('aria-pressed')==='true'||n.matches('nav > .active,[role=tablist] > [aria-selected=true]')
     if(!active(el))continue
     const group=selected.filter(n=>n.parentElement===el.parentElement&&type(n)==='button')
     if(group.length<2||group.some(n=>n!==el&&active(n)))continue
     for(const n of group)if(n!==el&&selected.indexOf(n)>selected.indexOf(el)){
       const i=selected.indexOf(el),j=selected.indexOf(n)
       selected[i]=n
       selected[j]=el
     }
   }
   for(const el of selected)sample(el,type(el),el.getAttribute('aria-controls')||el.getAttribute('popovertarget'))
   t.controlState=(el,id)=>{
     const dest=id?document.getElementById(id):el.matches('summary')?el.closest('details'):panels.get(el)
     const painted=node=>{
       const box=node.getBoundingClientRect()
       return t.visible(node)&&box.width>0&&box.height>0
     }
     const open=dest?painted(dest)&&(dest.open??true)&&
       (!panels.has(el)||Array.from(dest.querySelectorAll(options)).some(painted)):id?false:null
     return {
       value:JSON.stringify([el.innerText,el.disabled,el.ariaPressed,el.ariaSelected,el.ariaChecked,el.ariaLabel,el.value]),
       expanded:el.getAttribute('aria-expanded'),
       open
     }
   }
   // Clocks, carousels and other page activity are not evidence. Only compare
   // page-wide effects within the same click dispatch. For delayed responses,
   // require a change on the control itself or its declared destination.
   t.effectsByControl=new Set()
   const pageState=roots=>{
     // innerText includes fully transparent descendants. Restrict the scan to
     // a bounded sample of rendered text at the two edges of the click event.
     const text=[]
     for(const root of roots){
       const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
       for(let i=0;i<128;i++){
         const node=walker.nextNode()
         if(!node)break
         if(/\S/.test(node.data)&&t.visible(node.parentElement))text.push(node.data.slice(0,160))
       }
     }
     return JSON.stringify([window.scrollX,window.scrollY,location.hash,text])
   }
   // Programmatic Lenis scrolling can update targetScroll on every frame.
   // Require a new smooth scroll during this click and real travel afterwards.
   const scrolls=new Map()
   t.scrollResponse=i=>{
     const request=scrolls.get(i)
     return request&&t.scrolls>request.events&&Math.abs(request.l.actualScroll-request.from)>1
   }
   t.scrollPending=i=>scrolls.get(i)?.l.isScrolling==='smooth'
   // A new slide number is not sufficient when the picture for that slide
   // fails. Watch only local images changed by this dispatch, never background
   // requests or later timers. Keep source strings inside the isolated page.
   const images=root=>Array.from(root.querySelectorAll('img[src],img[srcset]')).slice(0,32)
     .map(img=>({img,src:img.getAttribute('src'),set:img.getAttribute('srcset'),current:img.currentSrc}))
   t.changedImages=new Map()
   window.addEventListener('click',event=>{
     const el=event.target.closest?.('[data-rq-control]')
     if(!el)return
     const i=Number(el.dataset.rqControl)
     t.effectsByControl.delete(i)
     t.changedImages.delete(i)
     scrolls.delete(i)
     const l=t.instances.length===1?t.instances[0]:null
     const from=l?.actualScroll,running=l?.isScrolling==='smooth',events=t.scrolls
     const local=el.closest('section,article,header,footer,aside')||document.body
     const roots=new Set([document.body,local])
     const initial=images(local)
     const before=pageState(roots),paint=t.paintState(el)
     window.addEventListener('click',after=>{
       if(after!==event)return
       if(l&&!running&&l.isScrolling==='smooth')scrolls.set(i,{l,from,events})
       const changed=[]
       for(const [index,{img,src,set}] of images(local).entries()){
         // Re-rendering an identical image tree isn't a visual response.
         const old=initial[index]
         if((!old||old.src!==src||old.set!==set)&&img.getClientRects().length)
           changed.push({img,previous:old?.current})
       }
       if(changed.length)t.changedImages.set(i,changed)
       if(before!==pageState(roots)||el.isConnected&&paint!==t.paintState(el))t.effectsByControl.add(i)
     },{once:true})
   },true)
   return {items,limited:controls.length>controlLimit||forms.length>formLimit}
 },{actions:plan.interactions,slider:plan.packages.some(p=>p.name==='swiper'),controlLimit,formLimit})
 if(items.limited)record('unverified','Controles','Muestra limitada a '+controlLimit+' controles y '+formLimit+' formularios')
 for(const {i,kind,selector,target,reset,filters,preview} of items.items.sort((a,b)=>Number(a.reset)-Number(b.reset))){
   const el=frame.locator('[data-rq-control="'+i+'"]')
   let watched,clicked=false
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
     if(!await frame.evaluate(i=>!!window.__rqTrace.findControl(i),i)||!await el.isVisible()){
       record('unverified',selector,'Control oculto tras otra interacción',selector)
       continue
     }
     if(reset){
       if(!await checkReset(frame,el,filters))throw Error('reset')
       record('verified',(filters?'Restablecer filtros ':'Restablecer ')+selector)
       continue
     }
     if(preview&&await el.evaluate(editablePreview)){
       record('verified','Vista previa editable '+selector)
       continue
     }
     const read=()=>el.evaluate((n,id)=>window.__rqTrace.controlState(n,id),target)
     // First paint and image decoding can overlap the initial pointer
     // movement on a large catalogue. Never retry a click with side effects.
     const readyTimeout=i===0?1500:800
     await el.hover({timeout:readyTimeout})
     const modal=kind==='button'&&await el.evaluate(()=>!!document.querySelector('dialog:modal'))
     const from=await read()
     const changed=async before=>{
       const candidate=target&&before===from&&await watchDisclosure(frame,selector,'#'+target)
       await el.click({timeout:readyTimeout})
       clicked=true
       watched=candidate
       const response=await frame.waitForFunction(({i,before,target,kind})=>{
         const t=window.__rqTrace,n=t.findControl(i)
         const images=t.changedImages.get(i)
         if(images){
           if(images.some(({img})=>img.complete&&!img.naturalWidth))return 'broken'
           if(!images.every(({img})=>img.complete&&img.naturalWidth&&t.visible(img)))return false
         }
         if(!n)return kind==='button'&&t.effectsByControl.has(i)
         const now=t.controlState(n,target)
         if(before.expanded!=null&&now.expanded===before.expanded)return false
         if(target||now.open!=null){
           return now.open!=null&&now.open!==before.open&&(now.expanded==null||now.expanded===String(now.open))
         }
         return images?.some(({img,previous})=>img.currentSrc!==previous)||
           t.effectsByControl.has(i)||t.scrollResponse(i)||now.value!==before.value
       },{i,before,target,kind},{timeout:500})
       if(await response.jsonValue()==='broken')throw Error('broken-media')
       if(await frame.evaluate(i=>window.__rqTrace.scrollPending(i),i))
         await frame.waitForFunction(i=>!window.__rqTrace.scrollPending(i),i,{timeout:2600})
     }
     await changed(from)
     watched=false
     if(kind==='toggle'){
       await changed(await read())
       const to=await read()
       if(to.open!==from.open||to.expanded!==from.expanded)throw Error()
     }else if(!modal&&await frame.evaluate(()=>!!document.activeElement?.closest('dialog:modal'))){
       // Native modal dialogs make all subsequent controls inert. Dismiss
       // only a dialog newly opened by this automatic click.
       await frame.page().keyboard.press('Escape')
     }
     record('verified',kind+' '+selector)
   }catch(error){
     if(error.message==='broken-media')record('failed',selector,'No se cargó la imagen mostrada por el control',selector)
     else if(kind==='toggle')record('failed',selector,'No se verificó apertura y cierre',selector,await observed(frame,watched))
     else if(clicked)record('partial',selector,'No se observó respuesta al clic',selector,{noClickEffect:true})
     else record('partial',selector,reset?'No se comprobó el restablecimiento':'No se pudo completar el clic',selector)
   }
 }
}
