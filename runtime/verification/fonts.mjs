import {collectFonts} from './font-samples.mjs'
import {decideGlyphs} from './font-decision.mjs'

const label=f=>[f.family,f.weight,f.style!=='normal'&&f.style].filter(Boolean).join(' ')

export async function actualFonts(page,frame,fonts,record){
 const {groups,failures}=await frame.evaluate(collectFonts,fonts)
 for(const {rule,actual,fontTarget} of failures){
   const reason=actual?'Se encontró '+label(actual)+(fontTarget?' en '+fontTarget:'')+' en lugar de la variante pedida':
     'No se encontró texto con la familia, peso o estilo pedidos'
   record(false,label(rule),reason,rule.selector,{
     code:actual?'font.required.variant':'font.required.missing',fontTarget,evidence:{rule,actual}
   })
 }
 if(!groups.length)return
 const cdp=await page.context().newCDPSession(frame).catch(()=>page.context().newCDPSession(page))
 try{
   await cdp.send('DOM.enable')
   await cdp.send('CSS.enable')
   const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true})
   const nodes=[]
   function visit(node){
     const attrs=node.attributes||[]
     const pos=attrs.findIndex((attr,i)=>i%2===0&&attr==='data-rq-font-probe')
     if(pos>=0)nodes[Number(attrs[pos+1])]=node
     for(const child of node.children||[])visit(child)
     if(node.contentDocument)visit(node.contentDocument)
   }
   visit(root)
   for(const f of groups){
     let status=true,reason='',checked=false,detail
     for(const index of f.indices){
       const el=nodes[index]
       for(const child of el?.children||[]){
         if(child.nodeType!==3||!/[\p{L}\p{N}]/u.test(child.nodeValue))continue
         const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId:child.nodeId})
         const result=decideGlyphs(f,fonts,child.nodeValue)
         if(!result)continue
         checked=true
         if(result.status==='verified')continue
         status=result.status
         const {code,evidence}=result
         const names=evidence.families.join(', ')
         detail={code,evidence}
         if(code==='font.optional.substituted'&&result.localOnly&&f.indices.length===1&&f.optionalLocal)
           detail.optionalLocal=f.optionalLocal
         reason=code==='font.variant.missing'?'La fuente cargada no incluye ese peso o estilo':
           code==='font.glyphs.mixed'?'Parte del texto usa otra fuente ('+names+')':'Tipo sustituido por '+names
         break
       }
       if(status!==true)break
     }
     if(!checked){
       status='unverified'
       detail={code:'font.glyphs.unmeasured'}
       reason='No se pudieron medir los caracteres'
     }
     if(status===true&&failures.some(({rule})=>rule.selector===f.selector&&rule.family.toLowerCase()===f.family.toLowerCase()&&
       (!rule.weight||rule.weight===f.weight)&&(!rule.style||rule.style===f.style)))continue
     record(status,label(f),reason,f.selector,detail)
   }
 }finally{
   await cdp.detach()
   await frame.evaluate(()=>document.querySelectorAll('[data-rq-font-probe]').forEach(el=>el.removeAttribute('data-rq-font-probe')))
 }
}
