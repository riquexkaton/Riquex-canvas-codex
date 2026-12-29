import {inspectLocalPreview} from '../adapters/browser.mjs'
import {VIEWPORT_DIMENSIONS} from '../adapters/shared.mjs'
import {prepare} from '../kit.mjs'
import {dependencies} from '../dependencies/requirements.mjs'
import {inline,withPreview} from '../preview/document.mjs'
import {verifyFrame} from '../verify.mjs'
import {verificationKey} from './cache.mjs'

export async function inspectDraft(w,html,p,options){
 const {signal}=options
 signal?.throwIfAborted()
 const start=Date.now()
 if(options.viewport) p={...p,...VIEWPORT_DIMENSIONS[options.viewport],viewport:options.viewport}
 const req=dependencies(html,p.requirements)
 const assets=w.resources.head(req)
 const rendered=prepare(html,p.id,req,false,assets)
 const preview=await inline(rendered)
 signal?.throwIfAborted()
 const visual=withPreview(preview,url=>inspectLocalPreview({url,outDir:w.s.capturesDir,filePrefix:p.id,width:p.width,height:p.height,viewportPreset:p.viewport,...options}))
 if(options.onlyShot)return visual
 const key=verificationKey(html,p,req)
 const cached=options.automatic&&!options.force?w.probes.get(key):null
 const run=()=>verifyFrame({preview,html,req,p,signal,exported:()=>w.exportDocument(html,p,rendered),
   frozen:()=>inline(prepare(html,p.id,req,true,assets))})
 const [report,initial]=await Promise.all([visual,cached||run()])
 // A new DOM, network or console finding always overrides a cache hit.
 signal?.throwIfAborted()
 const reuse=!!cached&&!report.findings.length
 const checks=cached&&!reuse?await run():initial
 signal?.throwIfAborted()
 if(!reuse){
   w.probes.delete(key)
   if(!report.findings.length&&checks.summary)w.probes.set(key,checks)
 }
 report.findings.unshift(...checks.findings)
 report.checks=checks.passed
 if(checks.summary)report.verification={...checks.summary,...(reuse?{cached:true,ms:0}:{})}
 report.durationMs=Date.now()-start
 // Only these partial probes can be reconsidered for a tightly scoped
 // repair. A missing capture, viewport or unverified check still blocks it.
 if(!report.incomplete&&checks.summary?.partial&&!checks.summary.unverified)report.partialChecks=true
 report.incomplete=!!report.incomplete||checks.incomplete
 return report
}
