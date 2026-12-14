export const formatPreview = `<script>
// Runs in the sandboxed preview. Never send the frame source to the preview.
(()=>{
 let current
 function restore(){
   if(!current)return
   const {el,style,text,initial}=current
   if(style===null)el.removeAttribute('style');else el.setAttribute('style',style)
   if(text)text.data=initial
   current=null
 }
 window.addEventListener('message',event=>{
  const msg=event.data
  if(event.source!==parent||msg?.type!=='rq:format')return
  const {session,action}=msg
  const reply=payload=>parent.postMessage({type:'rq:format-result',session,action,...payload},'*')
  if(action==='pick'){
   restore()
   const el=document.elementFromPoint(msg.x,msg.y)?.closest('*:not(svg,svg *)')
   if(!el||el.matches('body,html,iframe,script,style')||el.closest('[data-rq-bridge]'))return reply({})
   const path=[]
   for(let e=el;e&&e!==document.body;e=e.parentElement)path.unshift(Array.from(e.parentElement.children).indexOf(e))
   const text=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.data.trim())
   current={session,el,text,initial:text?.data,style:el.getAttribute('style')}
   const computed=getComputedStyle(el)
   const keys=['color','backgroundColor','borderTopColor','borderTopWidth','borderTopStyle','borderTopLeftRadius','fontFamily','fontStyle','fontSize','fontWeight','textAlign','textDecorationLine']
   reply({path,tag:el.localName,id:el.id,content:el.textContent,rect:el.getBoundingClientRect().toJSON(),style:Object.fromEntries(keys.map(k=>[k,computed[k]]))})
   return
  }
  if(current?.session!==session)return
  if(action==='cancel')return restore()
  if(action==='commit'){current=null;return}
  if(action==='preview'){
   const {el,text}=current
   if(msg.style===null)el.removeAttribute('style');else el.setAttribute('style',msg.style)
   if(text&&typeof msg.text==='string')text.data=msg.text
   reply({action:'bounds',rect:el.getBoundingClientRect().toJSON()})
  }
 })
})()
</script>`;
