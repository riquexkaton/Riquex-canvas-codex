import {parse} from 'parse5'
import {parse as parseScript} from 'acorn'
import {domReference} from './script-repairs.mjs'

// A document can change its own probes. Treat all identifiers as untrusted,
// and re-check the original source independently before making a suggestion.
const id=s=>typeof s==='string'&&/^#[a-z_][\w-]{0,70}$/i.test(s)
const attr=(node,name)=>node.attrs.find(a=>a.name===name)?.value
const source=(html,span)=>span&&html.slice(span.startOffset,span.endOffset)
// A visual hover or an unrelated text counter should neither certify the
// click nor prevent connecting an explicitly declared destination. Keep the
// allowlist small. Never assume a general script is free of click listeners.
function decorationOnly(html,nodes,button,panel,unique){
 for(const node of nodes){
   for(const a of node.attrs)if(a.name.startsWith('on')){
     if(node!==button||!/^on(?:mouseover|mouseout|mouseenter|mouseleave)$/.test(a.name)||
       !/^\s*this\.className\s*=\s*(['"])[a-zA-Z0-9 _-]{0,80}\1\s*;?\s*$/.test(a.value))return false
   }
   if(node.tagName!=='script')continue
   const loc=node.sourceCodeLocation
   if(!loc?.endTag||node.attrs.length||loc.endOffset-loc.startOffset>400)return false
   let ast
   try{ast=parseScript(html.slice(loc.startTag.endOffset,loc.endTag.startOffset),{ecmaVersion:'latest'})}catch{return false}
   const call=ast.body[0]?.expression
   if(ast.body.length!==1||call?.type!=='CallExpression'||call.optional||call.callee.name!=='setInterval'||call.arguments.length!==2)return false
   const [fn,period]=call.arguments,op=fn.body,member=op?.argument
   if(period.type!=='Literal'||!Number.isFinite(period.value)||fn.type!=='ArrowFunctionExpression'||fn.params.length||
      op.type!=='UpdateExpression'||member?.type!=='MemberExpression'||member.computed||member.property.name!=='textContent')return false
   const ref=member.object.type==='Identifier'?'#'+member.object.name:domReference(member.object)
   const counter=id(ref)&&unique(ref)
   if(!counter||!['p','output','span','time'].includes(counter.tagName)||counter.childNodes.length!==1||
      !/^\s*\d+\s*$/.test(counter.childNodes[0]?.value))return false
   for(let p=counter;p;p=p.parentNode)if(p===button||p===panel)return false
 }
 return true
}
function disclosurePatch(html,selector,target,kind,explicit){
 let duplicate=false
 const doc=parse(html,{sourceCodeLocationInfo:true,onParseError:e=>{if(e.code==='duplicate-attribute')duplicate=true}})
 if(duplicate)return
 const nodes=[],queue=[doc]
 while(queue.length){
   const node=queue.pop()
   if(node.tagName)nodes.push(node)
   for(const child of node.childNodes||[])queue.push(child)
 }
 const unique=s=>{
   const hits=nodes.filter(n=>attr(n,'id')===s.slice(1))
   if(hits.length===1)return hits[0]
 }
 const button=unique(selector),panel=unique(target)
 if(button?.tagName!=='button'||!panel||!button.sourceCodeLocation?.startTag||!panel.sourceCodeLocation?.startTag)return
 const dialog=panel.tagName==='dialog',controls=attr(button,'aria-controls'),expanded=attr(button,'aria-expanded')
 if(!/^(?:aside|div|section|nav|article|dialog|ul|menu|p|span|output)$/.test(panel.tagName)||
    (dialog?attr(panel,'open')!=null:attr(panel,'hidden')!=='')||
    (controls!=null&&controls!==target.slice(1))||(expanded!=null&&expanded!=='false')||
    (!explicit&&controls==null))return
 for(let el=button;el?.tagName;el=el.parentNode){
   if(['form','a'].includes(el.tagName)||el.attrs.some(a=>['form','disabled','inert','popovertarget','commandfor'].includes(a.name)))return
 }
 const open=node=>source(html,node.sourceCodeLocation.startTag)
 if(kind==='opacity'){
   // Restore only the static opacity of this panel. Keep hidden/open and
   // the existing click listener in charge of the actual transition.
   const span=panel.sourceCodeLocation.attrs.style
   const style=source(html,span)
   if(!style){
     const before=source(html,nodes.find(n=>n.tagName==='head')?.sourceCodeLocation?.endTag)
     if(!before)return
     const rule=target+(dialog?'[open]':':not([hidden])')+'{opacity:1}'
     return {before,after:'<style data-rq-repair>'+rule+'</style>'+before}
   }
   if(!/^style\s*=\s*(["'])[^'"&{}<>\/]*\1$/i.test(style))return
   const value=attr(panel,'style')
   if(value.match(/\bopacity\b/gi)?.length!==1)return
   const corrected=value.replace(/((?:^|;)\s*opacity\s*:\s*)0(?:\.0+)?(?=\s*(;|$))/i,(_,property)=>property+'1')
   if(value===corrected)return
   const before=open(panel),at=span.startOffset-panel.sourceCodeLocation.startTag.startOffset
   return {before,after:before.slice(0,at)+style.replace(value,()=>corrected)+before.slice(at+style.length)}
 }
 if(dialog)return
 const scripts=nodes.filter(n=>n.tagName==='script')
 if(kind==='disclose'){
   // Never take over an existing interaction or assume what an unconnected
   // "buy" button should do. Only reveal a requested, pre-existing panel.
   if(!decorationOnly(html,nodes,button,panel,unique))return
   const before=open(button)
   if(!before.endsWith('>')||before.endsWith('/>'))return
   const aria=(controls==null?' aria-controls="'+target.slice(1)+'"':'')+(expanded==null?' aria-expanded="false"':'')
   const click="const p=this.ownerDocument.getElementById('"+target.slice(1)+"');if(p){p.hidden=!p.hidden;this.setAttribute('aria-expanded',String(!p.hidden))}"
   return {before,after:before.slice(0,-1)+aria+' onclick="'+click+'">'}
 }
 if(kind==='sync'&&explicit&&scripts.length===1&&controls&&expanded==='false'){
   // A dedicated listener declares the panel expanded but assigns hidden=true.
   // Match the complete handler, excluding conditions, other listeners, data
   // processing and any author-defined business logic.
   const script=scripts[0]
   if(attr(script,'src')!=null||!script.sourceCodeLocation?.endTag)return
   const code=html.slice(script.sourceCodeLocation.startTag.endOffset,script.sourceCodeLocation.endTag.startOffset)
   const ref=s=>"document\\.(?:querySelector\\(\\s*['\"]"+s+"['\"]\\s*\\)|getElementById\\(\\s*['\"]"+s.slice(1)+"['\"]\\s*\\))"
   const handler=new RegExp('^\\s*'+ref(selector)+"\\.addEventListener\\(\\s*['\"]click['\"]\\s*,\\s*function\\s*\\(\\s*\\)\\s*\\{\\s*"+
     ref(target)+"\\.hidden\\s*=\\s*true\\s*;\\s*this\\.setAttribute\\(\\s*['\"]aria-expanded['\"]\\s*,\\s*['\"]true['\"]\\s*\\)\\s*;?\\s*\\}\\s*\\)\\s*;?\\s*$")
   if(handler.test(code))return {before:code,after:code.replace(/(\.hidden\s*=\s*)true/,'$1false')}
 }
}

export function actionRepair(html,requirements,findings){
 const failed=findings.filter(f=>f.category==='integration'&&f.status==='failed'&&f.disclosure&&id(f.selector)&&id(f.disclosure.target))
 for(const {selector,check,mode,disclosure:{target,kind}} of failed){
   if(mode!=='Player'||!failed.some(f=>f.mode==='HTML'&&f.selector===selector&&f.check===check&&
     f.disclosure.kind===kind&&f.disclosure.target===target))continue
   const explicit=requirements?.interactions?.some(a=>a.selector===selector&&a.action==='click'&&a.expect===target&&a.visible!==false)
   if(!explicit&&check!==selector)continue
   const patch=disclosurePatch(html,selector,target,kind,explicit)
   if(patch&&html.indexOf(patch.before)>=0&&html.indexOf(patch.before)===html.lastIndexOf(patch.before))
     return {targets:[selector,target],patches:[patch]}
 }
}
