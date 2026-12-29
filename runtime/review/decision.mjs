// @ts-check
import {critical,difference,keys} from './evidence.mjs'

/**
 * @typedef {import('./evidence.mjs').Finding} Finding
 * @typedef {{findings?:Finding[], verification?:object, incomplete?:boolean, manual?:string, pass:number}} Candidate
 * @typedef {Candidate & {findings:Finding[], clean?:Candidate, guard?:Candidate, created?:boolean,
 *   initial?:Finding[], initialIncomplete?:boolean, initialVerification?:object, firstFindings?:Set<string>}} Review
 * @typedef {{findings:Finding[], verification?:object, incomplete?:boolean}} Baseline
 * @typedef {'checked'|'pending'|'incomplete'|'restored'} Quality
 * @typedef {{source:'original'|'clean'|'guard'|'draft', quality:Quality, rollback:boolean,
 *    findings:Finding[], verification?:object, incomplete:boolean, keepOriginal:boolean,
 *    reason:string, corrections?:{initial:number,pending:number,resolved?:number,introduced?:number,unverified?:number}}} ReviewDecision
 */

/** @param {Review} draft */
function candidate(draft){
 const severe=critical(draft.guard?.findings??draft.findings)
 const clean=severe.size?draft.clean:undefined
 const compare=!!severe.size&&!draft.manual&&!draft.created&&!clean
 return {severe,clean,compare}
}

/** @param {Review} draft */
export function needsBaseline(draft){
 return !draft.initial&&candidate(draft).compare
}

/**
 * Pure decision. The status of a restoration is separate from verified improvements on an earlier pass.
 * @param {Review} draft
 * @param {Baseline} [measured]
 * @returns {ReviewDecision}
 */
export function decidePublication(draft,measured){
 const {severe,clean,compare}=candidate(draft)
 const baseline=draft.initial?{
   findings:draft.initial,verification:draft.initialVerification,incomplete:draft.initialIncomplete
 }:measured
 const prior=clean??draft.guard
 const regression=compare&&baseline&&difference(severe,critical(baseline.findings)).length>0
 const rollback=!!regression||!!prior
 const chosen=regression?baseline:prior??draft
 const findings=chosen.findings??[]
 const incomplete=!!chosen.incomplete||!!(compare&&!baseline)
 const keepOriginal=!!(draft.manual||regression||prior?.manual)
 const reason=regression?'critical-regression':clean?'last-clean-pass':draft.guard?'rejected-proposal':
   draft.manual?'diagnosis':incomplete?'missing-evidence':findings.length?'pending-findings':'verified'
 /** @type {ReviewDecision} */
 const decision={
   source:regression?'original':clean?'clean':draft.guard?'guard':draft.manual?'original':'draft',
   quality:rollback?'restored':incomplete?'incomplete':findings.length?'pending':'checked',
   keepOriginal,rollback,reason,findings,verification:chosen.verification,incomplete
 }
 if(draft.pass>1){
   const start=draft.firstFindings??keys(draft.initial),end=keys(findings)
   // A clean intermediate pass can contain verified fixes even when a later
   // edit is discarded. Restoring the pre-edit original earns no credit.
   const comparable=!incomplete&&!regression
   decision.corrections={initial:start.size,pending:end.size,...(comparable?
     {resolved:difference(start,end).length,introduced:difference(end,start).length}:{unverified:start.size})}
 }
 return decision
}
