import {catalog} from './catalog.mjs'
import {codeOnly,executable} from '../verification/plan.mjs'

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
