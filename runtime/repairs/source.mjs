import {parse} from 'parse5'
import postcss from 'postcss'

// Suggestions are patches against the submitted source, not a serialization
// of the rendered DOM. Never replace a similar string in a script or template.
const attr=(node,name)=>node.attrs.find(a=>a.name===name)?.value
export function sourceFor(html){
 let duplicate=false
 const doc=parse(html,{sourceCodeLocationInfo:true,onParseError:e=>{if(e.code==='duplicate-attribute')duplicate=true}})
 if(duplicate)return
 const nodes=[],stack=[doc]
 while(stack.length){
   const node=stack.pop()
   if(node.tagName)nodes.push(node)
   for(const child of node.childNodes||[])stack.push(child)
 }
 const only=list=>list.length===1?list[0]:undefined
 const unique=str=>str&&html.indexOf(str)===html.lastIndexOf(str)
 const slice=pos=>pos&&html.slice(pos.startOffset,pos.endOffset)
 const element=selector=>{
   if(typeof selector!=='string'||!/^(?:#[a-z_][\w-]*|[a-z][\w-]*(?:\.[\w-]+)?)$/i.test(selector))return
   const [tag,cls]=selector.split('.')
   return only(nodes.filter(n=>selector.startsWith('#')?attr(n,'id')===selector.slice(1):
     n.tagName===tag&&(!cls||attr(n,'class')?.split(/\s+/).includes(cls))))
 }
 const boundary=tag=>slice(nodes.find(n=>n.tagName===tag)?.sourceCodeLocation?.endTag)
 // A lazy image can carry its complete source next to a corrupt placeholder.
 // Rename the attribute in place. Keep large payloads out of the MCP patch,
 // reject remote resources and never activate markup from an SVG or template.
 function lazyImage(selector){
   const img=element(selector)
   if(img?.tagName!=='img'||img.namespaceURI!=='http://www.w3.org/1999/xhtml'||img.parentNode?.tagName==='picture'||
      img.attrs.some(a=>a.name.startsWith('on')||['srcset','data-srcset','data-original'].includes(a.name)))return
   const current=attr(img,'src'),lazy=attr(img,'data-src')
   if(!/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]{0,96}$/i.test(current)||
      !/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]{40,}={0,2}$/i.test(lazy)||
      current===lazy||nodes.some(n=>n.tagName==='script'&&(/\bdata-src\b|dataset\s*(?:\.|\[)/i.test(slice(n.sourceCodeLocation))||attr(n,'src'))))return
   const loc=img.sourceCodeLocation,src=loc?.attrs?.src,other=loc?.attrs?.['data-src']
   if(!src||!other||src.endOffset>other.startOffset||other.startOffset-loc.startOffset>640)return
   const before=html.slice(loc.startOffset,other.startOffset+'data-src'.length)
   if(!unique(before)||!/^src\s*=\s*(["'])[^'"<>&]*\1$/i.test(slice(src))||!/\sdata-src$/i.test(before))return
   return {before,after:html.slice(loc.startOffset,src.startOffset)+html.slice(src.endOffset,other.startOffset).trimStart()+'src'}
 }
 function stylePatch(css){
   const style='<style data-rq-repair>\n'+css+'\n</style>\n'
   const end=boundary('head')
   if(end)return unique(end)?{before:end,after:style+end}:undefined
   // An HTML document can omit head/body tags. Use a real head child as
   // the insertion point, even if its text contains a fake closing tag.
   const head=nodes.find(n=>n.tagName==='head')
   const last=head?.childNodes.filter(n=>n.tagName).at(-1)
   const before=slice(last?.sourceCodeLocation?.endTag)
   if(before&&unique(before))return {before,after:before+'\n'+style}
 }
 function inlineOpacity(selector){
   const loc=element(selector)?.sourceCodeLocation
   const span=loc?.attrs?.style,style=slice(span)
   if(!style)return
   const before=slice(loc.startTag)
   if(!unique(before)||!/^style\s*=\s*(["'])[^'"&{}<>/]*\1$/i.test(style)||style.match(/\bopacity\b/gi)?.length!==1)return
   const corrected=style.replace(/(^style\s*=\s*["']|;)(\s*opacity\s*:\s*)(?:0|0?\.\d+)(?=\s*["';])/i,(_,prefix,prop)=>prefix+prop+'1')
   if(style===corrected)return
   const offset=span.startOffset-loc.startTag.startOffset
   return {before,after:before.slice(0,offset)+corrected+before.slice(offset+style.length)}
 }
 // Preserve the exact responsive breakpoint. Only affect a single unambiguous
 // display declaration that belongs to the missing section itself.
 function reveal(selector){
   if(element(selector)?.tagName!=='section')return
   const matches=[]
   for(const style of nodes.filter(n=>n.tagName==='style'&&!attr(n,'media'))){
     const loc=style.sourceCodeLocation
     if(!loc?.endTag)continue
     const css=html.slice(loc.startTag.endOffset,loc.endTag.startOffset)
     let root
     try{root=postcss.parse(css)}catch{return}
     root.walkDecls('display',d=>{
       const rule=d.parent,media=rule.parent
       if(d.important||d.value!=='none'||rule.selector!==selector||media?.name!=='media'||media.parent!==root||
          !/^\s*(?:screen\s+and\s*)?\(\s*(?:max|min)-width\s*:\s*[\d.]+(?:px|em|rem)\s*\)\s*$/i.test(media.params))return
       const start=rule.source.start.offset
       const before=css.slice(start,rule.source.end.offset)
       if(!unique(before)||before.length>600||!/^display\s*:\s*none\s*;?$/.test(css.slice(d.source.start.offset,d.source.end.offset)))return
       const at=d.source.start.offset-start
       const after=before.slice(0,at)+before.slice(at).replace(/^display(\s*:\s*)none/,'display$1block')
       matches.push({before,after})
     })
   }
   return only(matches)
 }
 // Keep the original cascade, including subsequent mobile overrides.
 // Reduce only the measured surplus in static pixel padding. Never set
 // height, clip content, or disable scrolling to clear a fold warning.
 function reclaim({top,bottom,height,excess}){
   if(![top,bottom,height,excess].every(Number.isSafeInteger)||Math.min(top,bottom)<16||
      Math.max(top,bottom)>256||excess<9||excess>88||top+bottom-excess<32||height<320||height>4096||
      !element('main'))return
   const matches=[]
   const space=n=>n===16?'16px':'clamp(16px,calc('+n+'px + (100vh - '+height+'px) * '+
     ((n-16)/(top+bottom-32)).toFixed(5)+'),'+n+'px)'
   for(const style of nodes.filter(n=>n.tagName==='style'&&!attr(n,'media'))){
     const loc=style.sourceCodeLocation
     if(!loc?.endTag)continue
     const css=html.slice(loc.startTag.endOffset,loc.endTag.startOffset)
     let root
     try{root=postcss.parse(css)}catch{return}
     for(const rule of root.nodes){
       if(rule.type!=='rule'||rule.selector!=='main'||rule.nodes.some(d=>d.type==='rule'||/^(?:height|block-size|min-height|min-block-size)$/.test(d.prop)))continue
       const padding=rule.nodes.filter(d=>d.type==='decl'&&/^padding(?:-|$)/.test(d.prop))
       if(padding.length!==1||padding[0].important||!['padding','padding-block'].includes(padding[0].prop))continue
       const {prop,value}=padding[0]
       const px=value.trim().split(/\s+/)
       if(px.length>(prop==='padding'?4:2)||px[0]!==top+'px'||(px[prop==='padding'?2:1]??px[0])!==bottom+'px')continue
       const before=css.slice(rule.source.start.offset,rule.source.end.offset)
       if(before.length>800||!unique(before))continue
       const media='@media (min-width:960px) and (max-height:'+height+'px){main{padding-block:'+space(top)+' '+space(bottom)+'}}'
       if(!html.includes(media))matches.push({before,after:before+'\n'+media})
     }
   }
   return only(matches)
 }
 // Retain source spans so JS and media repairs can preserve all unrelated
 // bytes, including whitespace, quoting and inactive template content.
 return {element,stylePatch,inlineOpacity,reveal,reclaim,lazyImage,boundary,unique,nodes,attr,slice}
}
