// @ts-check
/**
 * @typedef {{connected:boolean, visible:boolean, changed:boolean, restored:boolean}} ResetField
 * @typedef {{fields:ResetField[], changedAtClick:boolean, settled:boolean}} ResetObservation
 */

/** @param {ResetObservation} observation */
export function decideReset({fields,changedAtClick,settled}){
  if(!fields.length)return 'control.reset.missing'
  if(fields.some(f=>!f.connected))return 'control.reset.replaced'
  if(!changedAtClick||!fields.some(f=>f.changed))return 'control.reset.unchanged'
  if(!settled||fields.some(f=>!f.visible||!f.restored))return 'control.reset.incomplete'
  return 'control.reset.verified'
}
