import {diagnostic} from '../verification/javascript.mjs'
import {parse} from 'acorn'

// Only inspect active, inline, classic scripts. No evaluation, rewriting of
// literals by substring, or reserialization of scripts by the parser.
export function inlineScripts(html,source){
 const scripts=[]
 for(const node of source.nodes.filter(n=>n.tagName==='script')){
   const loc=node.sourceCodeLocation
   if(!loc?.endTag||node.namespaceURI!=='http://www.w3.org/1999/xhtml'||
      node.attrs.some(a=>!['id','type'].includes(a.name))||
      !/^(?:(?:text|application)\/javascript)?$/i.test(source.attr(node,'type')||''))continue
   const code=html.slice(loc.startTag.endOffset,loc.endTag.startOffset)
   if(code.length>4*1024*1024)continue
   try{
     const ast=parse(code,{ecmaVersion:'latest',sourceType:'script'})
     scripts.push({node,code,ast,offset:loc.startTag.endOffset})
   }catch{}
 }
 return scripts
}
const literal=e=>e?.type==='Literal'&&typeof e.value==='string'?e.value:undefined
const ident=(e,name)=>e?.type==='Identifier'&&e.name===name
const member=(e,name)=>e?.type==='MemberExpression'&&!e.computed&&!e.optional&&ident(e.property,name)
export function domReference(e){
 if(e?.type!=='CallExpression'||e.optional||!ident(e.callee?.object,'document')||e.arguments.length!==1)return
 const value=literal(e.arguments[0])
 if(!value)return
 if(member(e.callee,'getElementById')&&/^[a-z_][\w-]{0,70}$/i.test(value))return '#'+value
 if(member(e.callee,'querySelector')&&/^(?:#[a-z_][\w-]*|[a-z][\w-]*(?:\.[\w-]+)?)$/i.test(value))return value
}

// Expand a local span only until it is unique. A large embedded photo must
// never become part of a returned patch just to disambiguate a variable.
function edit(html,script,start,end,replacement,limit=script.code.length,minimum=0){
 const at=script.offset+start,to=script.offset+end
 for(const size of [0,12,20,32,64,96]){
   const left=Math.max(script.offset+minimum,at-size),right=Math.min(script.offset+limit,to+size)
   const before=html.slice(left,right)
   if(before&&html.indexOf(before)===html.lastIndexOf(before))
     return {before,after:html.slice(left,at)+replacement+html.slice(to,right)}
 }
}
function assignment(statement){
 const e=statement?.expression
 if(e?.type==='CallExpression'&&!e.optional&&member(e.callee,'setProperty')&&member(e.callee.object,'style')&&
    e.arguments.length===2&&literal(e.arguments[0])==='font-family')
   return {target:domReference(e.callee.object.object),value:literal(e.arguments[1])}
 if(e?.type==='AssignmentExpression'&&e.operator==='='&&member(e.left,'fontFamily')&&member(e.left.object,'style'))
   return {target:domReference(e.left.object.object),value:literal(e.right)}
}
const same=(a,b)=>a&&a.target===b.target&&a.family===b.family&&a.fallback===b.fallback
function optionalFont(html,source,requirements,findings,scripts){
 const optional=f=>f.status==='partial'&&(!f.code||f.code==='font.optional.substituted')&&
   !f.evidence?.required&&!f.evidence?.web&&f.optionalLocal
 const hint=findings.find(f=>f.mode==='Player'&&optional(f))?.optionalLocal
 if(!hint||!findings.some(f=>f.mode==='HTML'&&optional(f)&&same(f.optionalLocal,hint))||
    requirements?.fonts?.length||requirements?.preserveFontFamily||requirements?.goals?.some(g=>/fuente|font|tipograf/i.test(g))||
    /@font-face|@import|<link\b[^>]*stylesheet|document\s*\.\s*fonts|new\s+FontFace\b/i.test(html))return
 const {target,family,fallback}=hint
 if(!/^[a-z][a-z0-9 _-]{0,65}$/i.test(family)||requirements?.goals?.some(g=>g.toLowerCase().includes(family.toLowerCase()))||
    !/^(?:serif|sans-serif|monospace|system-ui|cursive|fantasy)$/i.test(fallback)||
    !source.element(target)||source.nodes.filter(n=>n.tagName==='script').length!==scripts.length)return
 const candidates=scripts.filter(s=>/\b(?:fontFamily|font-family)\b/.test(s.code))
 if(candidates.length!==1||scripts.some(s=>s!==candidates[0]&&/\b(?:font|style|cssText|insertRule|setProperty|setAttribute)\b/.test(s.code)))return
 const [script]=candidates
 const statements=script.ast.body.filter(s=>!s.directive)
 if(statements.length!==1)return
 const stmt=statements[0],a=assignment(stmt)
 if(!a?.value||a.target!==target||stmt.end-stmt.start>400||
    source.element(target).sourceCodeLocation?.startOffset>=script.offset)return
 const names=a.value.split(',').map(n=>n.trim().replace(/^(['"])(.*)\1$/,'$2'))
 if(names.length!==2||names[0]!==family||names[1]!==fallback)return
 // The declared fallback is shown immediately. Preserve the original stack
 // wherever the optional face really exists. Never fetch or alias a typeface.
 const replacement='{\n const el=document.querySelector('+JSON.stringify(target)+');\n'+
   ' const fallback='+JSON.stringify(fallback)+';\n el.style.fontFamily=fallback;\n'+
   ' if(window.FontFace)new FontFace('+JSON.stringify(family)+','+JSON.stringify('local("'+family+'")')+
   ').load().then(()=>{\n  if(el.isConnected&&el.style.fontFamily===fallback)el.style.fontFamily='+
   JSON.stringify(a.value)+';\n },()=>{});\n}'
 if(/<\/script/i.test(replacement))return
 const patch=edit(html,script,stmt.start,stmt.end,replacement)
 if(patch)return {targets:[target],patches:[patch],reason:'La fuente opcional '+family+
   ' no está disponible. Se conserva si está instalada y se usa la reserva declarada '+fallback+' en caso contrario.'}
}

function visit(ast,fn){
 const pending=[[ast,null]]
 while(pending.length){
   const [node,parent]=pending.pop()
   if(fn(node,parent)===false)return false
   for(const v of Object.values(node)){
     if(Array.isArray(v)){
       for(const item of v)if(item?.type)pending.push([item,node])
     }else if(v?.type)pending.push([v,node])
   }
 }
 return true
}

function storage(html,findings,scripts,source){
 if(!findings.some(f=>f.mode==='Player'&&f.check==='JavaScript'&&f.status==='failed'&&
    diagnostic(f).code==='javascript.storage.sandboxed')||
    findings.some(f=>f.mode==='HTML'&&f.check==='JavaScript')||html.includes('__rqFrameStore'))return
 const uses=scripts.filter(s=>/\blocalStorage\b/.test(s.code))
 if(uses.length!==1||source.nodes.filter(n=>n.tagName==='script').length!==scripts.length||
    source.nodes.some(n=>n.attrs.some(a=>a.name.startsWith('on')&&/\blocalStorage\b/.test(a.value))))return
 const [script]=uses,refs=[]
 // Only unshadowed, direct calls with supported methods and literal keys.
 // Never attempt to write to the parent, change the sandbox or mask quota,
 // parsing, application and network errors.
 const safe=visit(script.ast,(n,p)=>{
   if(!ident(n,'localStorage'))return
   if(!p||p.object!==n||!['getItem','setItem','removeItem'].some(method=>member(p,method)))return false
   refs.push(p)
 })
 if(!safe||!refs.length||refs.length>16)return
 const calls=new Set()
 visit(script.ast,n=>{
   if(n.type==='CallExpression'&&!n.optional&&refs.includes(n.callee)&&
      n.arguments.length===(member(n.callee,'setItem')?2:1)&&literal(n.arguments[0])&&!n.arguments.some(a=>a.type==='SpreadElement'))
     calls.add(n.callee)
 })
 if(calls.size!==refs.length||!refs.some(n=>member(n,'getItem')))return
 const first=script.ast.body.find(s=>!s.directive)
 const helper='const __rqFrameStore=(()=>{\n try{return window.localStorage}catch(error){\n'+
   '  if(error.name!=="SecurityError")throw error;\n  const data=new Map();\n'+
   '  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,String(value))},removeItem:key=>{data.delete(key)}};\n'+
   ' }\n})();\n'
 const edits=refs.map(n=>({start:n.object.start,end:n.object.end,value:'__rqFrameStore'}))
 const leading=edits.find(e=>e.start===first.start)
 if(leading)leading.value=helper+leading.value
 else edits.unshift({start:first.start,end:first.start,value:helper})
 return changes(html,script,edits,'localStorage','El reproductor bloquea el almacenamiento. La copia aislada usará memoria temporal. El HTML conservará localStorage cuando esté disponible.')
}
function changes(html,script,edits,target,reason){
 const patches=[]
 let minimum=0
 const sorted=edits.sort((a,b)=>a.start-b.start)
 for(let i=0;i<sorted.length;i++){
   const e=sorted[i],patch=edit(html,script,e.start,e.end,e.value,sorted[i+1]?.start,minimum)
   if(!patch)return
   minimum=html.indexOf(patch.before)+patch.before.length-script.offset
   patches.push(patch)
 }
 return {targets:[target],patches,reason}
}

// A single literal write on an existing, unique text node. Moving or
// recovering arbitrary program logic would change its execution order.
export function textInitializer(source,script){
 const [stmt]=script.ast.body
 const e=stmt?.expression
 if(script.ast.body.length!==1||stmt.type!=='ExpressionStatement'||
    e.type!=='AssignmentExpression'||e.operator!=='='||!member(e.left,'textContent')||
    !literal(e.right)?.trim()||literal(e.right).length>200||script.code.length>500)return
 const target=domReference(e.left.object)
 if(!target?.startsWith('#'))return
 const el=source.element(target)
 if(!el||!['p','span','strong','output','h1','h2'].includes(el.tagName)||
    el.childNodes.some(n=>n.tagName)||!el.sourceCodeLocation?.endTag)return
 return {target,el}
}
function earlyWrite(source,findings,scripts){
 if(scripts.length!==1||source.nodes.filter(n=>n.tagName==='script').length!==1||
    !['Player','HTML'].every(mode=>findings.some(f=>f.mode===mode&&f.check==='JavaScript'&&f.status==='failed'&&
      diagnostic(f).code==='javascript.dom.null-text')))return
 const [script]=scripts,write=textInitializer(source,script)
 if(!write||write.el.sourceCodeLocation.startOffset<script.offset||script.node.parentNode?.tagName!=='head')return
 const before=source.slice(script.node.sourceCodeLocation),end=source.boundary('body')
 if(before&&end&&source.unique(before)&&source.unique(end))return {
   targets:[write.target],patches:[{before,after:''},{before:end,after:before+'\n'+end}],
   reason:'La inicialización se ejecuta antes de existir el texto. Se conserva el mismo script después de su destino.'
 }
}

export function scriptRepair(html,source,requirements,findings){
 if(!findings.some(f=>f.optionalLocal||f.check==='JavaScript'))return
 const scripts=inlineScripts(html,source)
 return optionalFont(html,source,requirements,findings,scripts)||storage(html,findings,scripts,source)||earlyWrite(source,findings,scripts)
}
