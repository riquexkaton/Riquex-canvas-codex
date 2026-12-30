import {setTimeout as delay} from 'node:timers/promises'
import {watchDisclosure,observed} from './disclosure.mjs'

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

// A closed-state selector matches nothing before dismissal and a hidden
// element afterwards. Require a transition on the same visible dialog.
async function closingDialog(frame,expect,visible){
 if(visible||!/^(?:dialog|(?:dialog)?#[a-zA-Z_][\w-]*):not\(\[open\]\)$/.test(expect))return
 return frame.evaluate(selector=>{
   const nodes=document.querySelectorAll(selector+'[open]')
   const dialog=nodes[0]
   if(nodes.length!==1||!(dialog instanceof HTMLDialogElement)||!window.__rqTrace.visible(dialog))return false
   window.__rqTrace.closingDialog=dialog
   return true
 },expect.slice(0,-':not([open])'.length))
}

export async function checkControls(frame,actions,record){
 const menus=[]
 const startedOutside=await frame.evaluate(()=>!document.querySelector('dialog:modal'))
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
       try{await el.hover({timeout:1500})}catch(error){
         let dismissed=false
         for(const menu of menus)if(await closeMenu(frame,menu,{selector,expect})){dismissed=true;break}
         if(!dismissed)throw error
         await el.hover({timeout:650})
       }
     }
     const before=await resultState(target,action)
     const closing=await closingDialog(frame,expect,visible)
     const gallery=['click','Enter','Space'].includes(action)&&await el.evaluate(n=>window.__rqTrace.watchGallery(n),null,{timeout:650})
     const closed=action==='click'&&visible&&!before&&await el.getAttribute('aria-expanded')==='false'
     const candidate=action==='click'&&visible&&!before&&await watchDisclosure(frame,selector,expect)
     if(['click','focus','hover'].includes(action))await el[action]({timeout:1500})
     else await el.press(action,{timeout:1500})
     watched=candidate
     if(closing){
       await frame.waitForFunction(expect=>{
         const t=window.__rqTrace,d=t.closingDialog
         return d.isConnected&&!d.open&&d.matches(expect)&&!t.visible(d)&&!document.querySelector('dialog:modal')
       },expect,{timeout:950})
       record('verified',action+' '+selector)
     }else if(!await resultChanged(target,action,before,visible)){
       record('partial',action+' '+selector,'El estado de '+expect+' ya se cumplía y no se observó un cambio',selector)
     }else if(gallery&&!await frame.waitForFunction(()=>window.__rqTrace.galleryChanged(),null,{timeout:650}).catch(()=>false)){
       record('partial',action+' '+selector,'No se verificó el cambio de imagen o diapositiva',selector)
     }else{
       if(closed)menus.unshift({selector,expect})
       record('verified',action+' '+selector)
     }
   }catch{record('failed',action+' '+selector,'No se verificó el estado de '+expect,selector,await observed(frame,watched))}
 }
 // End the explicit scenario before sampling unrelated controls. Otherwise
 // menu options that appeared during the scenario block the next probes.
 for(const menu of menus)await closeMenu(frame,menu)
 // A scenario can finish inside a lightbox. Preserve its live controls
 // for sampling and let the browser dismiss this exact modal afterwards.
 if(startedOutside)await frame.evaluate(()=>{
   const dialogs=document.querySelectorAll('dialog:modal')
   if(dialogs.length===1)window.__rqTrace.scenarioDialog=dialogs[0]
 })
}
