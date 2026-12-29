export const formatPreview = String.raw`<script>
// Runs in the sandboxed preview. Never send the frame source to the preview.
(()=>{
 let current
 const requested=new Set()
 const clean=name=>name.trim().replace(/^["']|["']$/g,'')
 const facesFor=name=>Array.from(document.fonts).filter(face=>clean(face.family).toLowerCase()===name.toLowerCase())
 function requestFonts(value){
   for(const family of ['Google Sans Flex','Google Sans Code']){
     if(!requested.has(family)&&value.toLowerCase().includes(family.toLowerCase())&&!facesFor(family).length){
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
   if(facesFor(msg.family).length)return
   await Promise.allSettled(msg.faces.map(async face=>{
     const bytes=Uint8Array.from(atob(face.source),c=>c.charCodeAt(0))
     const loaded=await new FontFace(face.family,bytes,face.descriptors).load()
     document.fonts.add(loaded)
   }))
   bounds()
   reportFont()
 })
 // Keep the declared family editable. Metrics are a warning in the sandbox,
 // never a replacement for Chromium's per-glyph check during review.
 let probe
 function reportFont(){
   if(!current)return
   const {el,session}=current
   const css=getComputedStyle(el)
   const stack=css.fontFamily.match(/"[^"]*"|'[^']*'|[^,]+/g)?.map(x=>x.trim())||[]
   if(!stack.length||document.fonts.status==='loading')return
   const family=clean(stack[0])
   const sample=el.textContent.slice(0,120).match(/[\p{L}\p{N}]/gu)?.join('')
   let warning=''
   // Platform aliases intentionally select a different face on each OS.
   // A custom @font-face with that name still requires a real match.
   const platformStack=stack.length>1&&/^(?:-apple-system|BlinkMacSystemFont)$/i.test(family)&&!facesFor(family).length
   if(sample&&!platformStack){
     probe??=document.createElement('canvas').getContext('2d')
     const width=(name,base)=>{
       probe.font=css.fontStyle+' '+css.fontWeight+' 48px '+name+', '+base
       return probe.measureText(sample).width
     }
     const available=name=>/^(?:serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-(?:serif|sans-serif|monospace|rounded)|math|emoji)$/i.test(name)||
       width(name,'serif')===width(name,'monospace')
     const faces=facesFor(family)
     const weight=Number(css.fontWeight)
     if(!available(stack[0])||faces.length&&faces.every(f=>f.status==='error')){
       const next=stack.slice(1).find(available)
       warning=next?'No se pudo usar '+family+'. Se muestra '+clean(next)+'.':'No se pudo usar '+family+'. Se muestra una fuente de reserva.'
     }else if(faces.length&&!faces.some(face=>{
       const [min,max=min]=face.weight.replace('normal','400').replace('bold','700').split(' ').map(Number)
       const style=face.style===css.fontStyle||css.fontStyle==='normal'&&face.style.startsWith('oblique 0deg')||
         css.fontStyle.startsWith('oblique')&&face.style.startsWith('oblique')
       return face.status==='loaded'&&style&&weight>=min&&weight<=max
     })){
       warning=family+' no tiene cargada la variante '+weight+(css.fontStyle==='italic'?' cursiva':'')+'.'
     }
   }
   parent.postMessage({type:'rq:format-result',session,action:'font',warning},'*')
 }
 document.fonts.addEventListener('loadingdone',reportFont)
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
   const families=Array.from(new Set(Array.from(document.fonts).filter(f=>f.status==='loaded').map(f=>clean(f.family)))).slice(0,32)
   reply({path,tag:el.localName,id:el.id,content:el.textContent,families,rect:el.getBoundingClientRect().toJSON(),style:Object.fromEntries(keys.map(k=>[k,computed[k]]))})
   return
  }
  if(current?.session!==session)return
  if(action==='font')return reportFont()
  if(action==='cancel')return restore()
  if(action==='commit'){resize.disconnect();current=null;return}
  if(action==='preview'){
   const {el,text}=current
   if(msg.style===null)el.removeAttribute('style');else el.setAttribute('style',msg.style)
   requestFonts(el.style.fontFamily)
   if(text&&typeof msg.text==='string')text.data=msg.text
   reply({action:'bounds',rect:el.getBoundingClientRect().toJSON()})
   reportFont()
  }
 })
})()
</script>`;
