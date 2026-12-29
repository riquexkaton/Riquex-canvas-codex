import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse} from 'parse5'
import {enhancePrototypeHtml} from './adapters/preview.mjs'
import {catalog} from './dependencies/catalog.mjs'
import {dependencies} from './dependencies/requirements.mjs'

export {catalog} from './dependencies/catalog.mjs'
export {dependencies,mergeRequirements,requirementsFromPrompt} from './dependencies/requirements.mjs'

const cache=new Map()
function asset(file){
 if(!cache.has(file))cache.set(file,readFileSync(new URL('../packages/prototype-kit/dist/'+file,import.meta.url),'utf8'))
 return cache.get(file)
}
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
