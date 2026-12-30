// Installed inside each isolated Player / HTML copy. The DOM, artwork and
// image URLs stay in the page. Only the outcome of the action is returned.
export function installGalleryChecks(){
 const t=window.__rqTrace
 t.watchGallery=button=>{
   t.galleryChanged=null
   const dialog=button.closest('dialog[open]')
   if(!dialog)return false
   const name=[button.id,button.getAttribute('aria-label'),button.innerText].join(' ')
   if(!/\b(?:anterior|siguiente|prev|previous|next)\b/i.test(name))return false
   const state=()=>{
     const media=Array.from(dialog.querySelectorAll('img,svg')).filter(n=>
       !n.closest('button,[role=button]')&&t.visible(n)&&n.getBoundingClientRect().width>0).slice(0,32)
     const markers=[dialog,...dialog.querySelectorAll('[data-index],[data-slide]')].slice(0,32)
     return {
       images:media.map(n=>n.localName==='img'?n.currentSrc:n.innerHTML),
       ready:media.every(n=>n.localName!=='img'||n.complete&&n.naturalWidth>0),
       index:markers.filter(n=>t.visible(n)).map(n=>n.dataset.index??n.dataset.slide).filter(v=>v!=null).join('|')
     }
   }
   const before=state()
   if(!before.images.length&&!before.index)return false
   t.galleryChanged=()=>{
     if(!dialog.open||!t.visible(dialog))return false
     const after=state()
     if(!after.ready)return false
     if(!before.images.length)return !!after.index&&after.index!==before.index
     return after.images.length>0&&(after.images.length!==before.images.length||
       after.images.some((value,i)=>value!==before.images[i]))
   }
   return true
 }
}
