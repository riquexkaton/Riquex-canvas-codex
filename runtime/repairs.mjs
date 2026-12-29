import {catalog} from './kit.mjs'
import {sourceFor} from './repair-source.mjs'
import {actionRepair} from './action-repairs.mjs'
import {scriptRepair} from './script-repairs.mjs'
import {executable} from './verification-plan.mjs'

// Only selectors produced by the local locators are eligible. Never interpolate
// arbitrary page text, attribute selectors, JS, URLs or CSS supplied by a frame.
const component=/^(?:#[a-z_][\w-]*|[a-z][\w-]*(?:\.[\w-]+|:nth-of-type\([1-9]\d*\))?)$/i
function localized(target){
 return target&&target.length<=160&&!/^(?:html|body|head)$/i.test(target)&&
   !/[\r\n]/.test(target)&&target.split(/ *> */).every(part=>component.test(part))
}
function fontRule(f,fonts){
 if(!localized(f.fontTarget))return
 const choices=fonts.filter(r=>r.selector===f.selector)
 if(choices.length!==1)return
 const font=choices[0]
 if(!font.digest&&!catalog.fonts.includes(font.family))return
 if(!/^[\p{L}\p{N} _-]{1,90}$/u.test(font.family))return
 const css=['font-family:"'+font.family+'"']
 if(font.weight)css.push('font-weight:'+font.weight)
 if(font.style)css.push('font-style:'+font.style)
 return css.join(';')
}

// Suggestions are reviewable source edits, never applied on a read or on finish.
// Keep changes narrow. No page-wide reset, hidden overflow or forced !important.
function motionRepair(html,source,requirements,findings){
 const target=requirements?.motionTarget
 if(!target||!localized(target)||!source.element(target))return
 const reduced=findings.find(f=>f.mode==='Movimiento reducido'&&f.hiddenTarget===target)
 if(reduced&&!findings.some(f=>f.mode==='Lienzo')){
   const patch=source.stylePatch('@media (prefers-reduced-motion: reduce){'+target+'{visibility:visible}}')
   if(patch)return {targets:[target],patches:[patch]}
 }
 // Do not overwrite an existing animation or invent an animation target.
 if(!requirements.libraries?.includes('gsap')||!['Player','HTML'].every(mode=>
   findings.some(f=>f.mode===mode&&f.check==='GSAP'&&f.status==='failed'&&f.idleTarget===target))||
   findings.some(f=>f.category==='integration'&&f.check!=='GSAP')||
   /\b(?:gsap|TweenMax|TweenLite)\s*[.\[(]|\b(?:animation|transition)\s*[:\-]/i.test(html)||
   /\b(?:addEventListener|setTimeout|setInterval|requestAnimationFrame)\b/.test(executable(html)))return
 const before=source.boundary('body')
 if(!before||!source.unique(before))return
 const script='<script data-rq-repair>if(window.gsap&&!matchMedia("(prefers-reduced-motion: reduce)").matches){window.gsap.from('+
   JSON.stringify(target)+',{y:20,duration:0.45,ease:"power2.out",clearProps:"transform"})}</script>'
 if(!html.includes(script))return {targets:[target],patches:[{before,after:script+before}]}
}
export function suggestPatch(html,requirements,findings,{partial=false}={}){
 if(!findings?.length)return
 const source=sourceFor(html)
 if(!source)return
 const script=scriptRepair(html,source,requirements,findings)
 const fold=findings.find(f=>f.category==='overflow'&&f.selector==='body'&&f.verticalSpace)
 const padding=fold&&source.reclaim(fold.verticalSpace)
 if(padding&&(!partial||script)&&!script?.patches.some(p=>p.before.includes(padding.before)||padding.before.includes(p.before))){
   return {targets:[...(script?.targets||[]),'main'],patches:[...(script?.patches||[]),padding],
     reason:(script?script.reason+' ':'')+'Se ajusta el espacio vertical de la cuadrícula en pantallas de escritorio de poca altura. Se mantienen al menos 16 px por lado.'}
 }
 if(script)return script
 if(partial)return
 for(const f of findings)if(f.category==='broken-media'&&localized(f.selector)){
   const patch=source.lazyImage(f.selector)
   if(patch)return {targets:[f.selector],patches:[patch],
     reason:'La imagen no carga. Se usará el archivo incrustado en data-src del mismo elemento y se comprobará su decodificación.'}
 }
 const action=actionRepair(html,requirements,findings)
 if(action)return action
 const motion=motionRepair(html,source,requirements,findings)
 if(motion)return motion
 const rules=new Set(),areas=new Set()
 const edits=new Map()
 for(const f of findings.slice(0,8)){
   let selector=f.selector,rule
   if(f.category==='hidden-section'&&f.revealTarget===selector&&localized(selector)){
     const patch=source.reveal(selector)
     if(patch){edits.set(patch.before,patch);areas.add(selector)}
     continue
   }else if(['contrast','hidden-section'].includes(f.category)&&localized(f.opacityTarget)){
     selector=f.opacityTarget
     const patch=source.inlineOpacity(selector)
     if(patch){edits.set(patch.before,patch);areas.add(selector);continue}
     rule='opacity:1'
   }else if(f.category==='contrast'&&['#000','#fff'].includes(f.suggestedColor)){
     if(findings.some(o=>o.category==='contrast'&&o.selector===selector&&o.suggestedColor!==f.suggestedColor))continue
     rule='color:'+f.suggestedColor
   }else if(f.category==='clipping'&&f.wrapTarget){
     selector=f.wrapTarget
     rule='white-space:normal;overflow-wrap:anywhere'
   }else if(f.category==='clipping'&&f.growTarget){
     selector=f.growTarget
     rule='block-size:auto;max-block-size:none'
   }else if(f.category==='overflow'&&f.fitTarget){
     selector=f.fitTarget
     rule='min-inline-size:0;max-inline-size:100%;box-sizing:border-box'
   }else if(f.category==='overflow'&&selector?.startsWith('#')){
     rule='box-sizing:border-box;max-inline-size:100%'
   }else if(f.category==='integration'&&f.fontTarget){
     // Require agreement between the two independent documents.
     if(!findings.some(o=>o.mode!==f.mode&&o.check===f.check&&o.selector===selector&&o.fontTarget===f.fontTarget))continue
     rule=fontRule(f,requirements?.fonts||[])
     selector=f.fontTarget
   }
   if(!rule||!localized(selector))continue
   const change=selector+'{'+rule+'}'
   if(html.includes(change))continue
   rules.add(change)
   areas.add(selector)
 }
 if(rules.size){
   const patch=source.stylePatch([...rules].join('\n'))
   if(!patch)return
   edits.set(patch.before,patch)
 }
 if(edits.size)return {targets:[...areas],patches:[...edits.values()]}
}
