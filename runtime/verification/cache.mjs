import {createHash} from 'node:crypto'
import {executable} from './plan.mjs'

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
