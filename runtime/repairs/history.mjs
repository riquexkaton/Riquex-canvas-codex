import {diagnostic} from '../verification/javascript.mjs'
import {createHash} from 'node:crypto'
import {sourceFor} from './source.mjs'
import {inlineScripts,textInitializer} from './scripts.mjs'

const id=s=>typeof s==='string'&&/^#[a-z_][\w-]{0,70}$/i.test(s)
const same=(a,b)=>a?.tagName===b.tagName&&a.namespaceURI===b.namespaceURI&&a.namespaceURI==='http://www.w3.org/1999/xhtml'
const pair=(findings,test)=>['Player','HTML'].every(mode=>findings.some(f=>f.mode===mode&&test(f)))
const attr=(node,key)=>node.attrs.find(a=>a.name===key)?.value
const only=(node,keys)=>node.attrs.every(a=>keys.includes(a.name))
const htmlOf=(source,node)=>source.slice(node.sourceCodeLocation)
function without(source,node,key){
 const loc=node.sourceCodeLocation,span=loc?.attrs?.[key]
 if(!span)return
 const raw=htmlOf(source,node)
 return raw.slice(0,span.startOffset-loc.startOffset).trimEnd()+raw.slice(span.endOffset-loc.startOffset)
}
function proposal(doc,before,after,targets,reason,asset){
 if(!before||before===after||!doc.unique(before)||after.length>(asset?8*1024*1024:8192))return
 if(asset)return {targets,patches:[{before,after}],reason,asset}
 return {targets,patches:[{before,after}],reason}
}

// Match a local raster by its actual element and unmodified alternative
// text. Never fetch an URL or fill a missing image with another illustration.
function image(doc,base,key){
 const n=doc.element(key),old=base.element(key)
 if(n?.tagName!=='img'||!same(old,n)||!attr(n,'alt')?.trim()||n.parentNode?.tagName==='picture'||
    old.parentNode?.tagName==='picture'||n.attrs.some(a=>['srcset','data-src'].includes(a.name)||a.name.startsWith('on'))||
    without(doc,n,'src')!==without(base,old,'src'))return
 const data=/^data:image\/(png|jpeg|webp|gif);base64,([a-z0-9+/]+={0,2})$/i
 const bad=attr(n,'src')?.match(data),good=attr(old,'src')?.match(data)
 if(!bad||!good||bad[1]!==good[1]||bad[2].length>=good[2].length||
    bad[2].length>16&&!good[2].startsWith(bad[2].replace(/=+$/,'')))return
 const bytes=Buffer.from(good[2],'base64')
 return proposal(doc,htmlOf(doc,n),htmlOf(base,old),[key],
   'La imagen incrustada está dañada. Se recupera la misma imagen de la versión comprobada de este frame.',
   {mime:'image/'+good[1],bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})
}

// Restore only the missing local disclosure, never a transaction, link,
// form submission, arbitrary handler or a change to the button caption.
function action(doc,base,key){
 const n=doc.element(key),old=base.element(key)
 if(n?.tagName!=='button'||!same(old,n)||attr(n,'onclick')!=null||!attr(old,'onclick')||
    without(base,old,'onclick')!==htmlOf(doc,n)||n.attrs.some(a=>['form','formaction','disabled','inert','popovertarget','commandfor','aria-expanded'].includes(a.name)))return
 for(let p=n.parentNode;p?.tagName;p=p.parentNode)
   if(['form','a'].includes(p.tagName)||attr(p,'inert')!=null)return
 const click=attr(old,'onclick').match(/^\s*document\.getElementById\((['"])([a-z_][\w-]{0,70})\1\)\.(showModal\(\)|hidden\s*=\s*false);?\s*$/i)
 if(!click||!click[0].includes('document.getElementById')||attr(n,'aria-controls')!=null&&attr(n,'aria-controls')!==click[2])return
 const target='#'+click[2],panel=doc.element(target),original=base.element(target)
 if(!panel||!same(original,panel)||htmlOf(doc,panel)!==htmlOf(base,original)||
    (click[3]==='showModal()'?panel.tagName!=='dialog'||attr(panel,'open')!=null:
      !['aside','section','div','p','output'].includes(panel.tagName)||attr(panel,'hidden')!==''))return
 const scripts=s=>s.nodes.filter(n=>n.tagName==='script').map(n=>htmlOf(s,n))
 if(JSON.stringify(scripts(doc))!==JSON.stringify(scripts(base)))return
 return proposal(doc,doc.slice(n.sourceCodeLocation.startTag),base.slice(old.sourceCodeLocation.startTag),[key,target],
   'Se perdió la apertura del panel local. Se conserva el botón y se recupera solo su acción anterior.')
}

function initializer(html,original,doc,base,findings,requirements){
 if(requirements?.libraries?.length||requirements?.packages?.length)return
 const oldScripts=inlineScripts(original,base),currentScripts=inlineScripts(html,doc)
 const previous=base.nodes.filter(n=>n.tagName==='script'),active=doc.nodes.filter(n=>n.tagName==='script')
 if(previous.length!==active.length||previous.length!==oldScripts.length||
    previous.filter((n,i)=>htmlOf(base,n)!==htmlOf(doc,active[i])).length!==1)return
 const matches=[]
 for(const prior of oldScripts){
   const key='#'+(attr(prior.node,'id')||'')
   if(!id(key)||base.element(key)!==prior.node||!only(prior.node,['id']))continue
   const node=doc.element(key),write=textInitializer(base,prior)
   if(!node||!same(prior.node,node)||!write||!node.sourceCodeLocation?.endTag||
      previous.indexOf(prior.node)!==active.indexOf(node))continue
   const current=doc.element(write.target)
   if(!current||htmlOf(doc,current)!==htmlOf(base,write.el)||current.sourceCodeLocation.endOffset>node.sourceCodeLocation.startOffset||
      write.el.sourceCodeLocation.endOffset>prior.offset)continue
   const external=attr(node,'src')!=null
   if(external){
     // The script requested by the draft itself must identify these exact
     // bytes. A matching name, nearby title or old URL proves nothing.
     const digest=createHash('sha256').update(prior.code).digest('base64')
     if(!only(node,['id','src','integrity'])||attr(node,'integrity')!=='sha256-'+digest||
        node.childNodes.some(n=>n.value?.trim())||!pair(findings,f=>f.check==='Script externo'&&f.status==='failed'))continue
   }else{
     if(!only(node,['id']))continue
     const script=currentScripts.find(s=>s.node===node)
     const [stmt,...rest]=script?.ast.body||[]
     const error=stmt?.argument
     if(rest.length||stmt?.type!=='ThrowStatement'||!['CallExpression','NewExpression'].includes(error.type)||
        error.callee.type!=='Identifier'||error.callee.name!=='Error'||error.arguments.length!==1||
        error.arguments[0].type!=='Literal'||typeof error.arguments[0].value!=='string')continue
     const message=error.arguments[0].value
     if(!message.trim()||!pair(findings,f=>f.check==='JavaScript'&&f.status==='failed'&&diagnostic(f).evidence?.error===message))continue
   }
   const patch=proposal(doc,htmlOf(doc,node),htmlOf(base,prior.node),[key,write.target],external?
     'La copia local comprobada coincide con la huella de integridad del script solicitado. Se incrusta en el mismo lugar.':
     'Una excepción sustituyó la inicialización del texto. Se recupera la instrucción local comprobada de este frame.')
   if(patch)matches.push(patch)
 }
 if(matches.length===1)return matches[0]
}

// The caller also verifies the saved version in isolation before exposing
// any of its spans. No other document, recovery file or global cache is used.
export function historyRepair(html,original,requirements,findings){
 if(!original||original===html||!findings?.length)return
 const doc=sourceFor(html),base=sourceFor(original)
 if(!doc||!base)return
 for(const f of findings){
   if(!id(f.selector))continue
   if(f.category==='broken-media'){
     const fix=image(doc,base,f.selector)
     if(fix)return fix
   }
   if(f.mode==='Player'&&pair(findings,g=>g.category==='integration'&&g.check===f.selector&&g.selector===f.selector&&
      g.status==='partial'&&g.noClickEffect===true)){
     const fix=action(doc,base,f.selector)
     if(fix)return fix
   }
 }
 if(findings.some(f=>f.check==='Script externo'||f.check==='JavaScript'))return initializer(html,original,doc,base,findings,requirements)
}
