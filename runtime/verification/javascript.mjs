// @ts-check
/**
 * Interpret browser diagnostics once. Preserve the original exception separately
 * for a literal comparison with a script in an earlier version of this frame.
 * @param {string} message
 */
export function javascriptError(message){
 const code=/Failed to read the 'localStorage' property.*sandboxed/.test(message)?'javascript.storage.sandboxed':
   message.includes("Cannot set properties of null (setting 'textContent')")?'javascript.dom.null-text':
   'javascript.exception'
 return {code,evidence:{error:message.slice(0,110)}}
}

/** @param {{check?:string, code?:string, message?:string, evidence?:{error?:string}}} finding */
export function diagnostic(finding){
 if(finding.code||finding.check!=='JavaScript')return finding
 // Legacy reports used "mode · check · raw exception".
 return javascriptError((finding.message||'').replace(/^[^·]+ · JavaScript · /,''))
}
