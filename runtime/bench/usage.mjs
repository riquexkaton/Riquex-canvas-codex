// App Server reports cumulative thread counters. Each turn has one baseline,
// even when events are repeated or a final notification follows publication.
const fields=['inputTokens','cachedInputTokens','outputTokens','reasoningOutputTokens','totalTokens']
function read(total){
 if(!total||fields.some(k=>!Number.isSafeInteger(total[k])||total[k]<0)||
    total.cachedInputTokens>total.inputTokens||total.reasoningOutputTokens>total.outputTokens||
    total.inputTokens+total.outputTokens!==total.totalTokens)throw Error('Contadores de tokens incoherentes')
 return Object.fromEntries(fields.map(k=>[k,total[k]]))
}
export function usageCounter(threadId,baseline=Object.fromEntries(fields.map(k=>[k,0]))){
 const before=read(baseline)
 let turn,last=before,count=0
 return {
   update({threadId:id,turnId,tokenUsage}){
     if(id!==threadId||!turnId||turn&&turn!==turnId)return false
     const next=read(tokenUsage?.total)
     if(next.totalTokens===last.totalTokens&&fields.every(k=>next[k]===last[k]))return false
     if(fields.some(k=>next[k]<last[k]))throw Error('El contador retrocedió durante el encargo')
     turn=turnId
     count++
     last=next
     return true
   },
   report(){
     if(!count)return null
     const usage=read(Object.fromEntries(fields.map(k=>[k,last[k]-before[k]])))
     return {...usage,uncachedInputTokens:usage.inputTokens-usage.cachedInputTokens,updates:count}
   }
 }
}

export function weighted(usage,rates){
 if(!usage||!rates)return null
 const {inputTokens,cachedInputTokens,outputTokens}=read(usage)
 if(![rates.input,rates.cached,rates.output].every(r=>Number.isFinite(r)&&r>=0))throw Error('Tarifas incompletas')
 return ((inputTokens-cachedInputTokens)*rates.input+cachedInputTokens*rates.cached+outputTokens*rates.output)/1e6
}

export function accepted(row){
 const v=row.verification
 return row.status==='completed'&&row.quality==='checked'&&row.pending===0&&
   row.visual===true&&row.functional===true&&row.captures>=row.passes&&row.passes>=1&&
   Number.isSafeInteger(v?.verified)&&v.verified>=0&&v.partial===0&&v.failed===0&&v.unverified===0
}

// App Server exposes tool calls, not pure inference time. Merge concurrent
// spans and keep host, model, dispatch and unobserved waits together.
export function intervals({events,turnMs,publishedMs}){
 if(!Number.isFinite(turnMs)||turnMs<0||!Array.isArray(events))return null
 const spans=events.map(({at,end})=>[at,end]).sort((a,b)=>a[0]-b[0])
 let toolsMs=0,cursor=0
 for(const [a,b] of spans){
   if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||a>b||b>turnMs)return null
   toolsMs+=Math.max(0,b-Math.max(a,cursor))
   cursor=Math.max(cursor,b)
 }
 return {toolsMs,otherMs:turnMs-toolsMs,
   afterPublishMs:Number.isFinite(publishedMs)&&publishedMs>=0&&publishedMs<=turnMs?turnMs-publishedMs:null}
}

// Failed attempts still consume time and quota. Missing data never means zero.
export function totals(rows,rates){
 const approved=rows.filter(accepted).length
 const sum=fn=>rows.length&&rows.every(row=>Number.isFinite(fn(row)))?rows.reduce((n,row)=>n+fn(row),0):null
 const credits=sum(row=>weighted(row.usage,rates))
 const tokens=sum(row=>row.usage?.totalTokens)
 return {attempts:rows.length,approved,credits,tokens,
   creditsPerAccepted:approved&&credits!==null?credits/approved:null,
   tokensPerAccepted:approved&&tokens!==null?tokens/approved:null}
}
