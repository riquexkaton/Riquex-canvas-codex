import {createHash} from 'node:crypto'

// Rules describe what to inspect. Detection must never authorise downloads, execute
// reference text or mutate a frame's saved dependencies.
export const profiles=[
 ['swiper','Swiper',/\bnew\s+(?:window\.)?Swiper\s*\(/],
 ['three','THREE',/\bTHREE\s*\./],
 ['animejs','anime',/\banime\s*(?:\(|\.(?:animate|timeline|createTimeline)\b)/],
 ['matter-js','Matter',/\bMatter\s*\./],
 ['chart.js','Chart',/\bnew\s+(?:window\.)?Chart\s*\(/],
 ['split-type','SplitType',/\bSplitType\s*(?:\(|\.create\b)/],
 ['lottie-web','lottie',/\b(?:lottie|bodymovin)\s*\.\s*loadAnimation\b/]
]
export function executable(html){
 return [...html.replace(/<!--[\s\S]*?-->/g,'').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
   .filter(([,attrs])=>!/\btype\s*=\s*["']?(?:application\/(?:ld\+)?json|text\/(?:template|plain))/i.test(attrs))
   .map(([,attrs,body])=>/\b(?:src|data-rq-vendor)\s*=/.test(attrs)?'':body).join('\n')
}
export function codeOnly(src){
 return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g,' ')
}
export function planFor(html,req){
 const source=executable(html),code=codeOnly(source)
 const packages=(req.packages||[]).map(p=>({...p}))
 for(const [name,global,pattern] of profiles){
   if(!packages.some(p=>p.name===name)&&pattern.test(code))
     packages.push({name,global:name==='lottie-web'&&/\bbodymovin\./.test(code)?'bodymovin':global})
 }
 const has=name=>req.libraries.includes(name)||packages.some(p=>p.name===name)
 const markup=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'')
 // Ask the browser for resolved families, including var(), shorthand and inline
 // declarations. A signal to inspect is never a request to install a font.
 const fonts=req.fonts
 const scanFonts=!!fonts.length||/@font-face\b|@import\b|<link\b[^>]*\bstylesheet\b|\bfont(?:-family)?\s*[:=]/i.test(markup)||
   /\b(?:FontFace|fontFamily)\b|\.\s*style\s*\.\s*font\s*=/.test(code)||
   (/\.\s*(?:(?:setProperty|setAttribute|insertRule)\s*\(|cssText\s*=)/.test(code)&&
    /@font-face\b|\bfont(?:-family)?\s*(?:['"]\s*,|:)/i.test(source))
 const combinations=[]
 if(has('lenis')&&has('gsap'))combinations.push('GSAP+Lenis')
 if(has('lenis')&&has('ScrollTrigger'))combinations.push('Lenis+ScrollTrigger')
 if(has('gsap')&&(fonts.length||/@font-face\b/i.test(markup)))combinations.push('GSAP+fonts')
 if(has('swiper')&&has('lenis'))combinations.push('Lenis+Swiper')
 if(has('swiper')&&has('gsap')&&/\b(?:realIndexChange|activeIndexChange|slideChange\w*|slide\w*Transition\w*|transitionStart|transitionEnd)\b/.test(source))
   combinations.push('GSAP+Swiper')
 if(has('three')&&has('gsap')&&/\b(?:rotation|position|quaternion|scale|camera|uniforms)\b/.test(source))combinations.push('Three+GSAP')
 const motion=!!req.motionTarget||!!req.libraries.length||has('animejs')||has('lottie-web')||/animation\s*[:\-]/i.test(markup)||/\.animate\s*\(/.test(code)
 const autoControls=/<(?:button|details|form)\b|\baria-(?:controls|expanded)=|role=["']?button\b/i.test(markup)
 const externalScript=/<script\b[^>]*\bsrc\s*=/i.test(html.replace(/<!--[\s\S]*?-->/g,''))||
   /\bimport\s*(?:\(|\s)|\bcreateElement\(\s*['"]script['"]/i.test(source)
 // A plain content page can still crash during initialisation, including
 // only in the sandboxed player. Probe both documents for these effects.
 const initialization=/\b(?:throw|localStorage|sessionStorage)\b|\bdocument\s*\.\s*(?:querySelector|getElementById)\s*\(/.test(code)
 const active=!!(motion||scanFonts||req.interactions?.length||packages.length||autoControls||externalScript||initialization)
 return {packages,fonts,scanFonts,combinations,motion,autoControls,active,libraries:req.libraries,motionTarget:req.motionTarget,interactions:req.interactions||[]}
}

// Reuse only successful technical probes, never screenshots or the live DOM audit.
// Normalize opaque paint literals in plain stylesheets, not selectors, dimensions,
// transparency, custom properties, text, scripts, URLs or the resource manifest.
export function verificationKey(html,p,req){
 if(!/<script\b[^>]*\bsrc\b|\b(?:getComputedStyle|styleSheets|cssText|outerHTML|innerHTML|textContent|currentColor|random|fetch|XMLHttpRequest|Date|color|backgroundColor)\b/i.test(executable(html))&&
   !/<script\b[^>]*\bsrc\b|@import\b|(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(html)){
   html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,block=>
     /^<style\b/i.test(block)&&!/[\\'"\/]/.test(block.slice(block.indexOf('>')+1,-8))?
       block.replace(/([;{]\s*(?:background-color|color|border-color)\s*:\s*)#(?:[a-f\d]{3}|[a-f\d]{6})(?=\s*[;}])/gi,'$1#paint'):block)
 }
 return createHash('sha256').update(JSON.stringify([p.id,p.width,p.height,p.interactive,req])).update(html).digest('hex')
}

export class ProbeCache {
 #entries=new Map()
 get(key){
   const hit=this.#entries.get(key)
   if(hit&&Date.now()-hit.time<120000)return structuredClone(hit.value)
   this.#entries.delete(key)
 }
 set(key,value){
   if(value.incomplete||value.findings.length)return
   this.#entries.set(key,{time:Date.now(),value:structuredClone(value)})
   if(this.#entries.size>24)this.#entries.delete(this.#entries.keys().next().value)
 }
 delete(key){this.#entries.delete(key)}
}
