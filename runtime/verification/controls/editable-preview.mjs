// A button being designed can be the *output* of an editor. Require a labelled
// preview and two independent, reversible bindings. A selector or matching
// caption alone must never exempt an inert action from the click probe.
export function editablePreview(button){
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
