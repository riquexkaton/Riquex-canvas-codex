// This function is serialized by Playwright. Keep all browser-only state inside it.
export function sampleControls({actions,slider,controlLimit,formLimit}){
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
   const inside=!!t.scenarioDialog?.contains(el)
   const closes=inside&&(el.matches('[command="close"],.close,[id^="close-"],[id$="-close"]')||
     /^(?:cerrar|close|dismiss|salir|×)(?:\s|$)/i.test(label))
   items.push({kind,selector:selector.slice(0,75),target,reset,filters,preview,i,inside,closes})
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
 t.openedDialogs=new Map()
 window.addEventListener('click',event=>{
   const el=event.target.closest?.('[data-rq-control]')
   if(!el)return
   const i=Number(el.dataset.rqControl)
   t.effectsByControl.delete(i)
   t.changedImages.delete(i)
   t.openedDialogs.delete(i)
   const modals=new Set(document.querySelectorAll('dialog:modal'))
   scrolls.delete(i)
   const l=t.instances.length===1?t.instances[0]:null
   const from=l?.actualScroll,running=l?.isScrolling==='smooth',events=t.scrolls
   const local=el.closest('dialog,section,article,header,footer,aside')||document.body
   const roots=new Set([document.body,local])
   const initial=images(local)
   const before=pageState(roots),paint=t.paintState(el)
   window.addEventListener('click',after=>{
     if(after!==event)return
     const opened=Array.from(document.querySelectorAll('dialog:modal')).filter(n=>!modals.has(n))
     if(opened.length===1)t.openedDialogs.set(i,opened[0])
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
 // Exercise navigation before a dismiss button, then the page behind it.
 // Preserve relative order within each group, including exclusive choices.
 const order=item=>item.inside?(item.closes?2:Number(item.reset)):3+Number(item.reset)
 items.sort((a,b)=>order(a)-order(b))
 return {items,scenario:!!t.scenarioDialog,limited:controls.length>controlLimit||forms.length>formLimit}
}
