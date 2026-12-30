import {watchDisclosure,observed} from './disclosure.mjs'
import {checkReset} from './reset.mjs'
import {editablePreview} from './editable-preview.mjs'
import {sampleControls} from './sample.mjs'

const controlLimit=32
const formLimit=2
// Isolated offline probes only. Never submit a form, follow a link, enter user
// data, or replay a button already covered by the explicit interaction script.
export async function autoControls(frame,plan,record){
 const items=await frame.evaluate(sampleControls,{
   actions:plan.interactions,slider:plan.packages.some(p=>p.name==='swiper'),controlLimit,formLimit
 })
 if(items.limited)record('unverified','Controles','Muestra limitada a '+controlLimit+' controles y '+formLimit+' formularios')
 let inScenario=items.scenario
 for(const {i,kind,selector,target,reset,filters,preview,inside,closes} of items.items){
   const el=frame.locator('[data-rq-control="'+i+'"]')
   let watched,clicked=false
   try{
     if(inScenario&&!inside){
       inScenario=false
       const open=()=>window.__rqTrace.scenarioDialog?.matches('dialog:modal')
       if(await frame.evaluate(open)){
         await frame.page().keyboard.press('Escape')
         await frame.waitForFunction(()=>!window.__rqTrace.scenarioDialog?.matches('dialog:modal'),null,{timeout:600})
           .catch(()=>record('unverified','Diálogo','La ventana sigue bloqueando la página tras Escape'))
       }
     }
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
       await checkReset(frame,el,filters,selector,record)
       continue
     }
     if(preview&&await el.evaluate(editablePreview)){
       record('verified','Vista previa editable '+selector)
       continue
     }
     const read=()=>el.evaluate((n,id)=>{
       const t=window.__rqTrace
       t.watchGallery(n)
       return t.controlState(n,id)
     },target)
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
       const response=await frame.waitForFunction(({i,before,target,kind,closes})=>{
         const t=window.__rqTrace,n=t.findControl(i)
         if(closes)return !t.scenarioDialog.open&&!t.visible(t.scenarioDialog)&&!document.querySelector('dialog:modal')
         // A dialog outside the bounded text sample can be the only
         // visible effect. Require a fresh modal from this click dispatch.
         const opened=t.openedDialogs.get(i)
         if(opened&&(!opened.matches('dialog:modal')||!t.visible(opened)))return false
         const images=t.changedImages.get(i)
         if(images){
           if(images.some(({img})=>img.complete&&!img.naturalWidth))return 'broken'
           if(!images.every(({img})=>img.complete&&img.naturalWidth&&t.visible(img)))return false
         }
         if(t.galleryChanged)return t.galleryChanged()
         if(opened&&kind==='button')return true
         if(!n)return kind==='button'&&t.effectsByControl.has(i)
         const now=t.controlState(n,target)
         if(before.expanded!=null&&now.expanded===before.expanded)return false
         if(target||now.open!=null){
           return now.open!=null&&now.open!==before.open&&(now.expanded==null||now.expanded===String(now.open))
         }
         return images?.some(({img,previous})=>img.currentSrc!==previous)||
           t.effectsByControl.has(i)||t.scrollResponse(i)||now.value!==before.value
       },{i,before,target,kind,closes},{timeout:500})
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
       await frame.waitForFunction(()=>!document.querySelector('dialog:modal'),null,{timeout:600})
     }
     record('verified',kind+' '+selector)
   }catch(error){
     if(error.message==='broken-media')record('failed',selector,'No se cargó la imagen mostrada por el control',selector)
     else if(kind==='toggle')record('failed',selector,'No se verificó apertura y cierre',selector,await observed(frame,watched))
     else if(clicked)record('partial',selector,'No se observó respuesta al clic',selector,{noClickEffect:true,code:'control.click.no-effect'})
     else record('partial',selector,reset?'No se comprobó el restablecimiento':'No se pudo completar el clic',selector,
        {code:reset?'control.reset.unverified':'control.click.unverified'})
   }
 }
}
