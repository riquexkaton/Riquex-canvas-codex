import {readFile,realpath} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {pathToFileURL} from 'node:url'
import {distribution} from '../../tools/distribution.mjs'
import {accepted,totals} from './usage.mjs'

function summarize(rows,rates){
 const sum=key=>rows.every(r=>Number.isFinite(r.usage?.[key]))?
   rows.reduce((n,r)=>n+r.usage[key],0):null
 return {...totals(rows,rates),input:sum('uncachedInputTokens'),cached:sum('cachedInputTokens'),
   output:sum('outputTokens'),checked:rows.filter(r=>r.quality==='checked'&&!r.pending).length,
   reviewed:rows.filter(r=>typeof r.visual==='boolean'&&typeof r.functional==='boolean').length}
}

function latency(pairs,key){
 const matched=pairs.filter(({control:a,saving:b})=>Number.isFinite(a[key])&&Number.isFinite(b[key])&&
   (key!=='checkedMs'||accepted(a)&&accepted(b)))
 const stats=variant=>{
   const series=matched.map(pair=>pair[variant][key]).sort((a,b)=>a-b)
   const summary=distribution(series)
   return summary?{median:summary.median,p90:series.length>=30?series[Math.ceil(.9*series.length)-1]:null}:null
 }
 const control=stats('control'),saving=stats('saving')
 return {pairs:matched.length,control,saving,reduction:reduction(control?.median,saving?.median)}
}

const reduction=(a,b)=>a>0&&Number.isFinite(b)?1-b/a:null
export function compare(pairs){
 if(!pairs?.length)throw Error('Faltan parejas de encargos')
 const {model,effort,rates}=pairs[0]?.control??{}
 const seen=new Set()
 for(const {id,control:a,saving:b} of pairs){
   if(!id||seen.has(id)||!a||!b)throw Error('Pareja ausente o repetida')
   seen.add(id)
   if(!model||!effort||!rates||!a.kind||!a.briefKey||!a.reviewMode||!(a.timeoutMs>0)||!(a.limit>0)||
      a.saving!==false||b.saving!==true||a.kind!==b.kind||a.limit!==b.limit||a.briefKey!==b.briefKey||
      a.timeoutMs!==b.timeoutMs||a.reviewMode!==b.reviewMode||
      [a,b].some(r=>r.model!==model||r.effort!==effort||!isDeepStrictEqual(r.rates,rates)||!r.status||['preflight','running'].includes(r.status)))
     throw Error('Condiciones diferentes en '+id)
 }
 const control=summarize(pairs.map(p=>p.control),rates)
 const saving=summarize(pairs.map(p=>p.saving),rates)
 const gains=Object.fromEntries(['tokens','credits','creditsPerAccepted','tokensPerAccepted']
   .map(k=>[k,reduction(control[k],saving[k])]))
 return {model,effort,control,saving,gains,
   latency:Object.fromEntries(['draftMs','firstVisibleMs','publishedMs','checkedMs','turnMs'].map(k=>[k,latency(pairs,k)]))}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const manifest=resolve(process.argv[2])
 const pairs=JSON.parse(await readFile(manifest,'utf8'))
 const seen=new Set()
 for(const p of pairs)for(const k of ['control','saving']){
   const {file,visual,functional}=p[k]
   const path=await realpath(resolve(dirname(manifest),file))
   if(seen.has(path))throw Error('Medición reutilizada')
   seen.add(path)
   p[k]={...JSON.parse(await readFile(path,'utf8')),visual,functional}
 }
 console.log(JSON.stringify(compare(pairs),null,2))
}
