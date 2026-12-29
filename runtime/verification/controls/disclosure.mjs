// Watch the exact button and destination across one real click. A failed
// click, an unrelated timer, or an unchanged visible element is insufficient.
export async function watchDisclosure(frame,selector,target){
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

export async function observed(frame,watched){
 if(!watched)return
 const disclosure=await frame.evaluate(()=>window.__rqTrace.disclosure()).catch(()=>undefined)
 if(disclosure)return {disclosure}
}
