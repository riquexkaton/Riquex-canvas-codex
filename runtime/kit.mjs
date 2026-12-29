import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse} from 'parse5'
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
// Earlier exports sometimes embed the pinned distributions in an anonymous
// IIFE. Compare the complete source, never the banner, version or global name.
const withoutMap=source=>source.trim().replace(/\/\/[#@][ \t]*sourceMappingURL=\S+$/,'').trimEnd()
// npm lenis@1.3.11, dist/lenis.min.js without its source map. Keep this
// embedded release in old exports. A version string alone is not a match.
const legacyLenis='35780133fcfc01c8b06d060b1b6bc01606b3c222fd91e28bb7aad3f56d704947'
function historicalLenis(source){
 return source?.includes('globalThis.Lenis=Lenis')&&createHash('sha256').update(source).digest('hex')===legacyLenis
}
function distribution(body){
 const code=withoutMap(body)
 for(const start of ['(function(){','(()=>{']){
   if(code.startsWith(start)&&code.endsWith('})();'))return withoutMap(code.slice(start.length,-5))
 }
 return code
}
function scriptSources(html){
 const scripts=[],stack=[parse(html,{sourceCodeLocationInfo:true})]
 while(stack.length){
   const node=stack.pop()
   // parse5 keeps template content separate from the active tree.
   for(const child of node.childNodes||[])stack.push(child)
   if(node.tagName!=='script'||node.namespaceURI!=='http://www.w3.org/1999/xhtml')continue
   const loc=node.sourceCodeLocation
   const attr=name=>node.attrs.find(a=>a.name===name)?.value
   if(!loc?.endTag||attr('nomodule')!==undefined||!/^(?:(?:text|application)\/javascript)?$/i.test(attr('type')?.trim()||''))continue
   const body=html.slice(loc.startTag.endOffset,loc.endTag.startOffset)
   scripts.push({loc,src:attr('src'),integrity:attr('integrity'),vendor:attr('data-rq-vendor'),empty:!body.trim(),
     plain:node.attrs.every(a=>['src','integrity','crossorigin','referrerpolicy','type'].includes(a.name)),
     code:node.attrs.every(a=>a.name==='type')?distribution(body):undefined})
 }
 return scripts
}
// An unversioned link can identify an exact local distribution by SRI.
// Conversely the path alone must not override a different integrity pin.
function matchesKit(script,name){
 if(!script.empty||!script.plain)return false
 const path=script.src.split(/[?#]/,1)[0]
 const pinned=path.includes('@'+catalog[name]+'/')||path.includes('/'+catalog[name]+'/')
 if(script.integrity===undefined)return pinned
 const hash=script.integrity.trim().match(/^(sha256|sha384|sha512)-([a-zA-Z0-9+/]+={0,2})$/)
 if(!hash||!pinned&&/[@/]\d+(?:\.\d+){1,2}(?:[+-][\w.-]+)?\//.test(path))return false
 return createHash(hash[1]).update(asset(name+'.min.js')).digest('base64')===hash[2]
}
const publicFonts=['Roboto','Open Sans','Poppins','Montserrat','Playfair Display','Lato','DM Sans']
// Read compound names before their prefixes. Only the exact public names above
// can suggest a download. Other names are verification hints for the author.
const relatedFonts=['Inter Tight','Roboto Mono','Roboto Slab','Roboto Condensed','Roboto Flex','Roboto Serif',
 'Open Sans Condensed','Montserrat Alternates','Montserrat Subrayada','Playfair Display SC']
const namedFont=new RegExp('\\b(?:fuente|tipograf[ií]a|font|google fonts)\\s+(?:["“\\x27]([^"”\\x27\\n]{1,80})["”\\x27]|('+
 [...relatedFonts.map(f=>f.replaceAll(' ','\\s+')),...publicFonts].join('|')+')(?![\\w-]))','gi')
function promptFonts(prompt){
 const fonts=[]
 const rest=prompt.replace(namedFont,(_,quoted,bare)=>{
   const name=quoted?quoted.trim():bare.replace(/\s+/g,' ')
   const matches=f=>f.toLowerCase()===name.toLowerCase()
   const known=publicFonts.find(matches)
   const family=known||catalog.fonts.find(matches)||relatedFonts.find(matches)||name
   if(family&&!fonts.some(f=>matches(f.family)))fonts.push(known&&name===(quoted||bare)?{family,source:'fontsource'}:{family})
   return ' '
 })
 for(const family of catalog.fonts){
   if(new RegExp('\\b'+family+'(?![\\w-]|\\s+tight\\b)','i').test(rest)&&!fonts.some(f=>f.family===family))fonts.push({family})
 }
 return fonts.slice(0,12)
}
// Strip only complete, explicitly negated dependencies, including coordinated
// lists. Stop at the next instruction so a subsequent positive request survives.
const responsiveTerm='(?:responsive|adaptativ[oa]|adaptables?|multidispositivo)'
const namedFamilies=[...relatedFonts,...catalog.fonts,...publicFonts].map(f=>f.replaceAll(' ','\\s+')).join('|')
const excludedItem='(?:(?:la\\s+)?(?:fuente|tipograf[ií]a|font|librer[ií]a|biblioteca|diseño)\\s+)?'+
 '(?:["“\\x27][^"”\\x27\\n]{1,90}["”\\x27]|(?:'+namedFamilies+'|gsap|scrolltrigger|lenis|three\\.?js|swiper(?:\\.?js)?|anime\\.?js|matter[.-]?js|lottie-web|'+responsiveTerm+')(?![\\w-]))'
const exclusions=new RegExp('\\b(?:sin|quita|elimina|evita|no (?:uses|utilices|incluyas|quiero)|without|remove)\\s+'+
 '(?:(?:usar|utilizar|incluir)\\s+)?'+excludedItem+'(?:\\s+(?:ni|y|e|or|and)\\s+'+excludedItem+')*','gi')
const adaptable=new RegExp('\\b'+responsiveTerm+'\\b','i')
export function requirementsFromPrompt(prompt=''){
 prompt=prompt.replace(exclusions,' ')
 const libraries=Object.keys(catalog).filter(k=>k!=='fonts'&&new RegExp('\\b'+k+'\\b','i').test(prompt))
 const fonts=promptFonts(prompt)
 // Keep an unrecognised type request through edits and manual reviews
 // without guessing a package, contacting a registry or storing the prompt.
 const preserveFontFamily=!fonts.length&&/\b(?:fuentes?|tipograf[ií]as?|fonts?|typefaces?|font-family)\b/i.test(prompt)
 const packages=[['three',/\bthree\.?js\b/i],['swiper',/\bswiper(?:\.?js)?\b/i],
   ['animejs',/\banime\.?js\b/i],['matter-js',/\bmatter[.-]?js\b/i],['lottie-web',/\blottie-web\b/i]].filter(([,pattern])=>pattern.test(prompt)).map(([name])=>({name}))
 return {...(libraries.length?{libraries}:{}),...(packages.length?{packages}:{}),...(fonts.length?{fonts}:{}),
   ...(preserveFontFamily?{preserveFontFamily:true}:{}),
   ...(adaptable.test(prompt)?{responsive:true}:{})}
}
export function mergeRequirements(base={},hint={},explicit={}){
 const combined={...base,...hint,...explicit}
 if(hint.libraries&&!explicit.libraries)combined.libraries=[...new Set([...(base.libraries||[]),...hint.libraries])]
 if(hint.packages&&!explicit.packages)combined.packages=[...(base.packages||[]),...hint.packages.filter(p=>!base.packages?.some(b=>b.name===p.name))]
 if(hint.fonts&&!explicit.fonts)combined.fonts=[...(base.fonts||[]),...hint.fonts.filter(f=>!base.fonts?.some(b=>b.family===f.family))].slice(0,12)
 return combined
}
// Formatting an element serializes quoted family names as HTML entities.
// Decode them in attributes only, before interpreting CSS semicolons.
const shorthandFont=new RegExp('\\s(["\\x27]?)('+catalog.fonts.join('|')+')\\1$','i')
function kitFonts(html){
 const families=new Set()
 const markup=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'')
 for(const [,sheet,double,single] of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>|\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)){
   const css=sheet??(double??single).replace(/&(?:quot|#0*34|#x0*22);/gi,'"').replace(/&(?:apos|#0*39|#x0*27);/gi,"'")
   for(const [,prop,value] of css.replace(/\/\*[\s\S]*?\*\//g,' ').matchAll(/(?:^|[;{])\s*(font(?:-family)?|--[\w-]+)\s*:\s*([^;}]+)/gi)){
     for(const item of value.split(',')){
       const token=item.replace(/\s*!\s*important\s*$/i,'').replace(/\)+\s*$/,'').trim().replace(/\s+/g,' ')
       const shorthand=prop.toLowerCase()!=='font-family'&&token.match(shorthandFont)
       families.add((shorthand?shorthand[2]:token.replace(/^(['"])(.*)\1$/,'$2')).toLowerCase())
     }
   }
 }
 return families
}
export function dependencies(html,req={}){
 const scripts=codeOnly(executable(html))
 const libraries=new Set(req.libraries)
 if(/\bScrollTrigger\b|\bscrollTrigger\s*:/.test(scripts))libraries.add('ScrollTrigger')
 if(libraries.has('ScrollTrigger')||/\bgsap\s*(?:\.|\()/.test(scripts))libraries.add('gsap')
 if(/\b(?:new\s+(?:window\.)?Lenis|rqLenis)\s*\(/.test(scripts))libraries.add('lenis')
 const used=kitFonts(html)
 const fonts=[...(req.fonts||[])]
 for(const family of catalog.fonts){
   if(used.has(family.toLowerCase())&&!fonts.some(f=>f.family.toLowerCase()===family.toLowerCase()))fonts.push({family,auto:true})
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
 const names=['gsap','ScrollTrigger','lenis'].filter(name=>libraries.includes(name))
 const scripts=names.length&&(/<script\b[^>]*(?:src|data-rq-vendor)\s*=/i.test(html)||
   names.includes('lenis')&&html.includes('globalThis.Lenis=Lenis')||
   names.some(name=>html.includes(withoutMap(asset(name+'.min.js')))))?scriptSources(html):[]
 const omit=new Set()
 for(const name of names){
   const src=new RegExp('\\b'+name+'(?:\\.min)?\\.js(?:[?#].*)?$','i')
   const linked=scripts.filter(s=>s.src&&src.test(s.src.split(/[?#]/,1)[0]))
   // Prefer the local copy for matching CDN versions. Never override a user-pinned alternative.
   if(scripts.some(s=>s.vendor===name)||linked.some(s=>!matchesKit(s,name)))continue
   const kit=asset(name+'.min.js')
   const embedded=name==='lenis'&&!linked.length&&!scripts.some(s=>s.code===withoutMap(kit))&&
     scripts.find(s=>historicalLenis(s.code))
   const code=embedded?embedded.code:kit
   const pinned=withoutMap(code)
   for(const s of scripts)if(s.code===pinned||linked.includes(s))omit.add(s.loc)
   if(name==='lenis')head+='<style data-rq-kit>/*'+asset('lenis.LICENSE')+'*/'+asset('lenis.css')+'</style>'
   // The Lenis distribution exports globalThis.Lenis but also declares minified
   // helpers at script scope. Isolate those from variables in the prototype.
   head+=tag(name==='lenis'?'(()=>{\n'+code+'\n})();':code)
   if(name==='ScrollTrigger')head+=tag('if(window.gsap&&window.ScrollTrigger)gsap.registerPlugin(ScrollTrigger)')
 }
 // Keep all unrelated markup byte for byte. The kit is now available before
 // the probe and the first application script in both portable HTML and Player.
 for(const loc of [...omit].sort((a,b)=>b.startOffset-a.startOffset)){
   html=html.slice(0,loc.startOffset)+html.slice(loc.endOffset)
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
