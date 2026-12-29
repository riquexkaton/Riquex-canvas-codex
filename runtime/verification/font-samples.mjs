// Runs in the isolated Player and portable HTML. Inspect the cascade once, then
// ask Chromium which fonts actually supplied the glyphs of direct text nodes.
export function collectFonts(fonts){
 const clean=name=>name.trim().replace(/^["']|["']$/g,'')
 const faces=Array.from(document.fonts)
 const contracts=fonts.filter(f=>!f.auto)
 const missing=new Set(contracts)
 const targets=new Map()
 for(const rule of contracts){
   if(!rule.selector)continue
   let roots
   try{roots=document.querySelectorAll(rule.selector)}catch{continue}
   for(const root of roots){
     if(!targets.has(root))targets.set(root,{rules:[],hit:false})
     targets.get(root).rules.push(rule)
   }
 }
 const groups=new Map()
 const samples=[]
 const generic=/^(?:system-ui|ui-(?:serif|sans-serif|monospace|rounded)|sans-serif|serif|monospace|fantasy|cursive|math|emoji|fangsong)$/i
 const platform=/^(?:-apple-system|BlinkMacSystemFont|Arial|Times New Roman|Segoe UI|Helvetica(?: Neue)?|Courier New)$/i
 for(const el of document.querySelectorAll('body,body *')){
   const text=Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.data).join('')
   if(!/[\p{L}\p{N}]/u.test(text))continue
   const css=getComputedStyle(el)
   if(css.visibility!=='visible'||css.fontSize==='0px')continue
   if(!el.getClientRects().length){
     if(css.display!=='contents')continue
     const range=document.createRange()
     range.selectNodeContents(el)
     if(!range.getClientRects().length)continue
   }
   const family=clean(css.fontFamily.match(/^(?:"[^"]*"|'[^']*'|[^,]+)/)?.[0]||'')
   const name=family.toLowerCase(),weight=Number(css.fontWeight),style=css.fontStyle
   const rules=contracts.filter(f=>f.family.toLowerCase()===name)
   const fits=f=>(!f.weight||f.weight===weight)&&(!f.style||f.style===style)
   const selected=rules.filter(f=>!f.selector&&fits(f))
   // Walk rendered words, including split headings, before skipping system
   // fonts. Otherwise one correct heading can hide all the substituted ones.
   let nearest=true,word=true
   for(let node=el;targets.size&&node;node=node.parentElement){
     const target=targets.get(node)
     if(target){
       const matches=target.rules.filter(f=>rules.includes(f)&&fits(f))
       if(matches.length){
         target.hit=true
         selected.push(...matches)
       }else if(nearest){
         const mismatch={el,root:node,family,weight,style}
         if(target.sample)target.multiple=true
         target.sample??=mismatch
         // Allow locally emphasized words and independently styled blocks.
         // A plain span with a different family still changes a heading.
         if(node===el||word&&/^(?:H[1-6]|P|LABEL|BUTTON)$/.test(node.tagName)&&
            !target.rules.some(f=>rules.includes(f)))target.wrong??=mismatch
       }
       nearest=false
     }
     word=word&&node.localName==='span'
   }
   for(const item of selected)missing.delete(item)
   const matching=faces.filter(f=>clean(f.family).toLowerCase()===name)
   // Keep measuring explicit inline generics after a conditional local family
   // falls back. A clean result must have real glyphs on the same text node.
   const inlineGeneric=generic.test(family)&&el.style?.fontFamily===family
   if(!family||!rules.length&&!matching.length&&!inlineGeneric&&(platform.test(family)||generic.test(family)))continue
   // A required heading must not mask other weights, styles or character sets.
   const selector=selected.find(f=>f.selector)?.selector
   const key=JSON.stringify([name,weight,style,selector])
   if(!groups.has(key)){
     const supported=!matching.length||matching.some(face=>{
       const [a,b=a]=face.weight.replace('normal','400').replace('bold','700').split(' ').map(Number)
       const angles=face.style.match(/-?[\d.]+(?=deg)/g)?.map(Number)||[]
       const upright=style==='normal'&&angles.length&&angles[0]<=0&&angles.at(-1)>=0
       const slant=style.startsWith('oblique')&&face.style.startsWith('oblique')
       return face.status==='loaded'&&weight>=a&&weight<=b&&(face.style===style||upright||slant)
     })
     groups.set(key,{family,weight,style,selector,supported,web:!!matching.length,
       required:!!rules.length,generic:generic.test(family)&&!matching.length,
       indices:[],seen:new Set(),ranges:new Set(),priority:0})
   }
   const group=groups.get(key)
   if(!group.required&&!group.web&&el.style?.fontFamily){
     const pair=css.fontFamily.split(',').map(clean)
     if(pair.length===2&&generic.test(pair[1])&&/^[a-z][a-z0-9 _-]{0,65}$/i.test(family)){
       const target=locator(el,el)
       if(target)group.optionalLocal=group.optionalLocal===undefined?{target,family,fallback:pair[1]}:null
     }
   }
   // Keep the six-sample cap. Prefer a later Unicode range over another
   // sample of Latin text so a new writing system can reveal substitution.
   if(group.priority>=6)continue
   const ranges=group.ranges.size,seen=group.seen.size
   for(const c of text)if(/[\p{L}\p{N}]/u.test(c)){
     group.seen.add(c)
     group.ranges.add(c.codePointAt(0)>>>7)
   }
   if(seen===group.seen.size)continue
   const priority=ranges!==group.ranges.size
   const full=group.indices.length>=6||samples.length>=96
   if(full&&(!priority||group.indices.length<=group.priority))continue
   const index=full?group.indices.pop():samples.length
   samples[index]=el
   if(priority)group.indices.splice(group.priority++,0,index)
   else group.indices.push(index)
 }
 // Provide a precise repair target only if the selector is unambiguous in
 // this document. Keep the original selector for the requirement itself.
 function locator(el,root){
   let path=''
   let reached=false
   for(let n=el;n;n=n.parentElement){
     if(n===root)reached=true
     const id=n.id?'#'+CSS.escape(n.id):''
     const tag=CSS.escape(n.localName)
     const cls=Array.from(n.classList).find(c=>/^[a-z_][\w-]{0,35}$/i.test(c))
     const part=id&&document.querySelectorAll(id).length===1?id:cls?tag+'.'+cls:tag
     const tail=path?' > '+path:''
     path=part+tail
     if(path.length>160)return
     if((reached||part===id)&&document.querySelectorAll(path).length===1&&document.querySelector(path)===el)return path
     let index=1
     for(let prev=n.previousElementSibling;prev;prev=prev.previousElementSibling)if(prev.localName===n.localName)index++
     path=tag+':nth-of-type('+index+')'+tail
   }
 }
 const violations=new Map()
 for(const target of targets.values()){
   const wrong=target.wrong??(!target.hit&&target.sample)
   if(!wrong)continue
   const rule=target.rules.find(f=>missing.has(f))??target.rules[0]
   const issue=violations.get(rule)
   if(issue){issue.fontTarget=undefined;continue}
   const {el,root,...actual}=wrong
   violations.set(rule,{actual,fontTarget:target.multiple?undefined:locator(el,root)})
 }
 const failures=Array.from(new Set([...missing,...violations.keys()]),rule=>({rule,...violations.get(rule)}))
 // Batch writes after all layout reads. Markers exist only in the probe copies.
 samples.forEach((el,i)=>el.setAttribute('data-rq-font-probe',String(i)))
 return {groups:Array.from(groups.values(),({seen,ranges,priority,...group})=>group),failures}
}
