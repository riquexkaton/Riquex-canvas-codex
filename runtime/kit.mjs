import {readFileSync} from 'node:fs'
import {enhancePrototypeHtml} from '../packages/server/dist/preview.js'
import {codeOnly,executable} from './verification-plan.mjs'

const cache=new Map()
function asset(file){
 if(!cache.has(file))cache.set(file,readFileSync(new URL('../packages/prototype-kit/dist/'+file,import.meta.url),'utf8'))
 return cache.get(file)
}
export const catalog={gsap:'3.13.0',ScrollTrigger:'3.13.0',lenis:'1.3.17',fonts:['Manrope','Inter','Google Sans Flex','Google Sans Code']}
function fontCss(family){
 if(family==='Inter'||family==='Manrope')return asset(family.toLowerCase()+'.css')
 if(!cache.has(family)){
   const dir=new URL('../packages/canvas-ui/src/fonts/',import.meta.url)
   const css=readFileSync(new URL('fonts.css',dir),'utf8').match(/@font-face\s*\{[^}]+\}/g)
     .filter(rule=>rule.includes("'"+family+"'")).join('\n')
     .replace(/url\(\.\/([\w.-]+)\)/g,(_,name)=>'url(data:font/woff2;base64,'+readFileSync(new URL(name,dir)).toString('base64')+')')
   cache.set(family,css)
 }
 return cache.get(family)
}
function tag(code){
 return '<script data-rq-kit>'+code.replace(/<\/script/gi,'<\\/script')+'</script>'
}
export function requirementsFromPrompt(prompt=''){
 prompt=prompt.replace(/\b(?:sin|quita|elimina|no uses|without|remove)\s+(?:usar\s+)?(?:gsap|scrolltrigger|lenis|manrope|inter|google sans (?:flex|code)|three\.?js|swiper|anime\.?js|matter[.-]?js|lottie-web)\b/gi,'')
 const libraries=Object.keys(catalog).filter(k=>k!=='fonts'&&new RegExp('\\b'+k+'\\b','i').test(prompt))
 const fonts=catalog.fonts.filter(f=>new RegExp('\\b'+f+'\\b','i').test(prompt)).map(family=>({family}))
 const packages=[['three',/\bthree\.?js\b/i],['swiper',/\bswiper(?:\.?js)?\b/i],
   ['animejs',/\banime\.?js\b/i],['matter-js',/\bmatter[.-]?js\b/i],['lottie-web',/\blottie-web\b/i]].filter(([,pattern])=>pattern.test(prompt)).map(([name])=>({name}))
 const quoted=prompt.match(/(?:fuente|tipograf[ií]a|font)\s+["'“]([^"'”\n]{1,80})["'”]/i)?.[1]
 if(quoted&&!fonts.some(f=>f.family.toLowerCase()===quoted.toLowerCase()))fonts.push({family:quoted})
 for(const family of ['Roboto','Open Sans','Poppins','Montserrat','Playfair Display','Lato','DM Sans']){
   if(!new RegExp('(?:fuente|tipograf[ií]a|font|google fonts)\\s+["“\\x27]?'+family+'\\b','i').test(prompt))continue
   const known=fonts.find(f=>f.family.toLowerCase()===family.toLowerCase())
   if(known)known.source='fontsource'
   else fonts.push({family,source:'fontsource'})
 }
 return {...(libraries.length?{libraries}:{}),...(packages.length?{packages}:{}),...(fonts.length?{fonts}:{}),
   ...(/\b(responsive|adaptativ[oa]|multidispositivo)\b/i.test(prompt)?{responsive:true}:{})}
}
export function mergeRequirements(base={},hint={},explicit={}){
 const combined={...base,...hint,...explicit}
 if(hint.libraries&&!explicit.libraries)combined.libraries=[...new Set([...(base.libraries||[]),...hint.libraries])]
 if(hint.packages&&!explicit.packages)combined.packages=[...(base.packages||[]),...hint.packages.filter(p=>!base.packages?.some(b=>b.name===p.name))]
 if(hint.fonts&&!explicit.fonts)combined.fonts=[...(base.fonts||[]),...hint.fonts.filter(f=>!base.fonts?.some(b=>b.family===f.family))].slice(0,12)
 return combined
}
export function dependencies(html,req={}){
 const scripts=codeOnly(executable(html))
 const libraries=new Set(req.libraries)
 if(/\bScrollTrigger\b|\bscrollTrigger\s*:/.test(scripts))libraries.add('ScrollTrigger')
 if(libraries.has('ScrollTrigger')||/\bgsap\s*(?:\.|\()/.test(scripts))libraries.add('gsap')
 if(/\b(?:new\s+(?:window\.)?Lenis|rqLenis)\s*\(/.test(scripts))libraries.add('lenis')
 const css=(html.match(/<style\b[^>]*>[\s\S]*?<\/style>|style=(?:"[^"]+"|'[^']+')/gi)||[]).join(' ')
 const fonts=[...(req.fonts||[])]
 for(const family of catalog.fonts){
   if(new RegExp('(?:font(?:-family)?|--[\\w-]+)\\s*:[^;}]*\\b'+family+'\\b','i').test(css)&&
     !fonts.some(f=>f.family.toLowerCase()===family.toLowerCase()))fonts.push({family})
 }
 return {...req,libraries:[...libraries],fonts}
}
// Raw documents stay small. Expand the same pinned assets in the panel, audit and export.
export function prepare(html,id,req={},freeze=false,external=''){
 if(html.includes('data-rq-loader="true"'))return enhancePrototypeHtml(html,id,freeze)
 const {libraries,fonts}=dependencies(html,req)
 let head=''
 for(const family of catalog.fonts){
   if(fonts.some(f=>f.family.toLowerCase()===family.toLowerCase()&&f.source&&f.source!=='local'))continue
   if(!fonts.some(f=>family.toLowerCase()===f.family.toLowerCase()))continue
   if(new RegExp('@font-face\\s*\\{[^}]*font-family\\s*:\\s*[\\x22\\x27]?'+family+'\\s*[\\x22\\x27]?\\s*[;}]','i').test(html))continue
   head+='<style data-rq-font="'+family+'">'+fontCss(family)+'</style>'
 }
 for(const name of ['gsap','ScrollTrigger','lenis']){
   if(!libraries.includes(name))continue
   const src=new RegExp('<script\\b[^>]*\\bsrc\\s*=\\s*["\\x27][^"\\x27]*?\\b'+name+'(?:\\.min)?\\.js(?:[?#][^"\\x27]*)?["\\x27][^>]*>\\s*</script>','gi')
   // Prefer the local copy for matching CDN versions. Never override a user-pinned alternative.
   html=html.replace(src,s=>s.includes('@'+catalog[name]+'/')||s.includes('/'+catalog[name]+'/')?'':s)
   if(src.test(html)||html.includes('data-rq-vendor="'+name+'"'))continue
   if(name==='lenis')head+='<style data-rq-kit>/*'+asset('lenis.LICENSE')+'*/'+asset('lenis.css')+'</style>'
   // The Lenis distribution exports globalThis.Lenis but also declares minified
   // helpers at script scope. Isolate those from variables in the prototype.
   const code=asset(name+'.min.js')
   head+=tag(name==='lenis'?'(()=>{\n'+code+'\n})();':code)
   if(name==='ScrollTrigger')head+=tag('if(window.gsap&&window.ScrollTrigger)gsap.registerPlugin(ScrollTrigger)')
 }
 if(libraries.includes('lenis')){
   head+=tag('window.rqLenis=function(options={}){if(window.__rqLenis)return window.__rqLenis;const g=window.gsap;const l=new Lenis({...options,autoRaf:!g});if(g){if(window.ScrollTrigger)l.on("scroll",ScrollTrigger.update);g.ticker.add(t=>l.raf(t*1000))}return window.__rqLenis=l}')
 }
 // Enhance the original first, so minified library text cannot trigger preview heuristics.
 // Self-contained package frames must not request code, media or data over the network.
 if(external.includes('<script data-rq-package>')){
   head='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; object-src \'none\'; form-action \'none\'; base-uri \'none\'">'+head
 }
 head+=external
 const enhanced=enhancePrototypeHtml(html,id,freeze)
 if(!head)return enhanced
 if(/<head\b[^>]*>/i.test(enhanced))return enhanced.replace(/<head\b[^>]*>(?:\s*<meta\b[^>]*>)*/i,m=>m+head)
 return enhanced.replace(/^(\s*(?:<!doctype[^>]*>\s*)?(?:<html\b[^>]*>)?)/i,m=>m+head)
}
