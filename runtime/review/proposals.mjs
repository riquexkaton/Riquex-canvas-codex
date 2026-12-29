// @ts-check
/**
 * @typedef {{before:string, after:string}} Patch
 * @typedef {{targets?:string[], patches:Patch[], reason?:string,
 *   asset?:{mime:string, bytes:number, sha256:string}}} Candidate
 * @typedef {{id:string, ticket:string, pass:number, snapshot:{version:string}}} Pass
 * @typedef {Candidate & {rule:'history'|'local', ruleVersion:1, evidence:string[],
 *   preconditions:{id:string, ticket:string, pass:number, baseVersion:string}}} RepairProposal
 */

/**
 * Bind a patch to one pass of one frame. Only the coordinator can reveal
 * the binary payload, after the workspace and ticket have been validated.
 * @param {Pass & {findings:import('./evidence.mjs').Finding[]}} draft
 * @param {Candidate} candidate
 * @param {RepairProposal['rule']} rule
 * @returns {RepairProposal}
 */
export function bindProposal(draft,candidate,rule){
 const evidence=[...new Set(draft.findings.filter(f=>!f.selector||candidate.targets?.includes(f.selector))
   .map(f=>f.code||f.category))]
 const {id,ticket,pass,snapshot}=draft
 return {...candidate,rule,ruleVersion:1,evidence,preconditions:{id,ticket,pass,baseVersion:snapshot.version}}
}

/**
 * @param {Pass & {proposalId?:string, suggestedPatch?:RepairProposal}} d
 * @param {{action:string, proposalId?:string, patches?:Patch[], dependencies?:object}} request
 */
export function resolvePatches(d,{action,proposalId,patches,dependencies}){
 if(proposalId===undefined)return patches
 const proposal=d.suggestedPatch
 const pre=proposal?.preconditions
 if(action!=='patch'||!d.proposalId||proposalId!==d.proposalId||patches!==undefined||dependencies!==undefined||
    !pre||pre.ticket!==d.ticket||pre.pass!==d.pass||pre.id!==d.id||pre.baseVersion!==d.snapshot.version)
   throw Error('La propuesta debe pertenecer a este pase y aplicarse por separado')
 return proposal.patches
}
