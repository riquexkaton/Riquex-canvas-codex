// @ts-check
/**
 * @typedef {{code?:string, category:string, severity?:string, selector?:string, viewport?:string,
 *   message?:string, mode?:string, check?:string, scope?:string, state?:string,
 *   evidence?:{target?:string,error?:string}}} Finding
 */
// Identity is independent of the translated message on structured reports.
// Older recordings may only have a selector and a human-readable message.
/** @param {Finding} f */
export const priority=f=>Number(f.severity==='error')*2+Number(f.category==='integration')

/** @param {Finding[]} [list] */
export function keys(list=[]){
 return new Set(list.flatMap(f=>{
   const legacy=f.code?undefined:f.message?.replace(/\d+/g,'#').slice(0,90)
   const subject=f.selector??(f.evidence?.target?undefined:legacy)
   const test=f.category==='integration'?[f.mode,f.check??(legacy?.split(' · ').slice(0,2).join(' · '))]:[]
   const cause=f.code==='javascript.exception'||f.code==='browser.console'?f.evidence?.error:undefined
   return (f.viewport||'').split(', ').map(v=>
     JSON.stringify([v,f.category,f.severity,subject,f.evidence?.target,f.code,f.scope,f.state,cause,...test]))
 }))
}
/** @param {Finding[]} [list] */
export const critical=list=>keys(list?.filter(f=>f.severity==='error'&&['integration','overflow','console','broken-media','hidden-section'].includes(f.category)))
/** @param {Set<string>} a @param {Set<string>} b */
export const difference=(a,b)=>[...a].filter(x=>!b.has(x))
// Keep the full evidence locally. Collapse matching positive probes across both
// documents for MCP, retaining view-specific failures and the exact counts.
/** @param {string[]} list @param {{cached?:boolean}} [summary] */
export function compactChecks(list,summary){
 if(summary?.cached)return undefined
 if(!list||list.length<=6)return list
 const names=new Set(list)
 /** @param {string} name */
 const both=name=>names.has('Player '+name)&&names.has('HTML '+name)
 return list.flatMap(label=>{
   if(label.startsWith('HTML ')&&both(label.slice(5)))return []
   if(label.startsWith('Player ')&&both(label.slice(7)))return ['Player+HTML '+label.slice(7)]
   return [label]
 })
}
// Keep the full, severity-sorted list for scoring, rollback and proposals.
// The first eight entries sent to the reviewer should also cover other
// categories when a carousel reports the same failure for every slide.
/** @template {Finding} F @param {F[]} list */
export function compactFindings(list){
 if(list.length<=8)return list
 const categories=new Set(),reasons=new Set()
 const first=[],different=[],repeats=[]
 for(const f of list){
   const cause=f.code||(f.category==='integration'?f.message?.split(' · ').slice(2).join(' · '):'')
   const reason=JSON.stringify([f.category,cause])
   if(!categories.has(f.category))first.push(f)
   else if(!reasons.has(reason))different.push(f)
   else repeats.push(f)
   categories.add(f.category)
   reasons.add(reason)
 }
 return [...first,...different,...repeats].slice(0,8)
}
