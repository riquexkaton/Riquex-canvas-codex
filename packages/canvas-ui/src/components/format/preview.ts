export const formatPreview = `<script>
// Runs in the sandboxed preview. Never send the frame source to the preview.
(()=>{
 let current
 const requested=new Set()
 function requestFonts(value){
   for(const family of ['Google Sans Flex','Google Sans Code']){
     if(!document.querySelector('style[data-rq-font="'+family+'"]')&&!requested.has(family)&&value.toLowerCase().includes(family.toLowerCase())){
       requested.add(family)
       parent.postMessage({type:'rq:request-font',family},'*')
     }
   }
 }
 function bounds(){
   if(current)parent.postMessage({type:'rq:format-result',session:current.session,action:'bounds',rect:current.el.getBoundingClientRect().toJSON()},'*')
 }
 requestFonts(Array.from(document.querySelectorAll('style,[style],link[rel=stylesheet]'),el=>el.getAttribute('style')||el.href||el.textContent).join(' '))
 window.addEventListener('message',async event=>{
   const msg=event.data
   if(event.source!==parent||msg?.type!=='rq:font'||!requested.has(msg.family))return
   await Promise.all(msg.faces.map(async face=>{
     const bytes=Uint8Array.from(atob(face.source),c=>c.charCodeAt(0))
     const loaded=await new FontFace(face.family,bytes,face.descriptors).load()
     document.fonts.add(loaded)
   }))
   bounds()
 })
 // Computed fontFamily returns a stack, even if its first face is unavailable.
 function resolvedFamily(stack){
   const probe=document.createElement('canvas').getContext('2d')
   for(const family of stack.split(',').map(x=>x.trim())){
     const name=family.replace(/["']/g,'')
     if(['Google Sans Flex','Google Sans Code'].includes(name))return name
     if(/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-serif|ui-sans-serif|ui-monospace|ui-rounded)$/i.test(family))return family
     const width=base=>{
       probe.font='48px '+family+', '+base
       return probe.measureText('Riquex MWim 12345').width
     }
     if(width('serif')===width('monospace'))return name
   }
   return 'serif'
 }
 const resize=new ResizeObserver(bounds)

 function restore(){
   if(!current)return
   const {el,style,text,initial}=current
   if(style===null)el.removeAttribute('style');else el.setAttribute('style',style)
   if(text)text.data=initial
   resize.disconnect();current=null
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
   resize.observe(el);const computed=getComputedStyle(el);requestFonts(computed.fontFamily)
   const keys=['color','backgroundColor','borderTopColor','borderTopWidth','borderTopStyle','borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius','cornerTopLeftShape','cornerTopRightShape','cornerBottomRightShape','cornerBottomLeftShape','borderRightStyle','borderBottomStyle','borderLeftStyle','borderRightWidth','borderBottomWidth','borderLeftWidth','fontFamily','fontStyle','fontSize','fontWeight','textAlign','textDecorationLine']
   reply({path,tag:el.localName,id:el.id,content:el.textContent,rect:el.getBoundingClientRect().toJSON(),style:{...Object.fromEntries(keys.map(k=>[k,computed[k]])),fontFamily:resolvedFamily(computed.fontFamily)}})
   return
  }
  if(current?.session!==session)return
  if(action==='cancel')return restore()
  if(action==='commit'){resize.disconnect();current=null;return}
  if(action==='preview'){
   const {el,text}=current
   if(msg.style===null)el.removeAttribute('style');else el.setAttribute('style',msg.style)
   requestFonts(el.style.fontFamily)
   if(text&&typeof msg.text==='string')text.data=msg.text
   reply({action:'bounds',rect:el.getBoundingClientRect().toJSON()})
  }
 })
})()
</script>`;
