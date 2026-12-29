import {randomUUID} from 'node:crypto'
import {bindProposal} from './proposals.mjs'
import {suggestPatch} from '../repairs/suggest.mjs'

// Keep the version, target and evidence with the local patch. The public
// response references large assets by an opaque ID scoped to this ticket.
export function offer(d,measured,recovered){
 d.suggestedPatch=undefined
 d.proposalId=undefined
 if(!measured||d.guard||d.pass>=3||d.mode==='economy'||d.manual==='report')return
 const candidate=recovered??suggestPatch(d.input.html,d.input.requirements,d.findings,{partial:d.incomplete})
 if(!candidate)return
 const rule=recovered?'history':'local'
 d.suggestedPatch=bindProposal(d,candidate,rule)
 const {preconditions,...publicPatch}=d.suggestedPatch
 if(candidate.asset&&candidate.patches.some(p=>p.before.length>8192||p.after.length>8192)){
   d.proposalId=randomUUID()
   const {patches,...summary}=publicPatch
   return {...summary,proposalId:d.proposalId}
 }
 return publicPatch
}
