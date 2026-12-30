import {claim,measured} from './session.mjs'
import {text} from './result.mjs'

export function reserveInspection(draft,region,target){
 if(!region?.trim()||draft.left<1||draft.looked)throw Error('Se requiere una región y presupuesto de captura disponible')
 const start=Date.now()
 const requested=target?.trim().replace(/(\d)\s*[x×]\s*(\d)/i,'$1×$2')
 if(target!==undefined&&!draft.scope?.some(v=>v===requested||v.match(/\d+×\d+/)?.[0]===requested))
   throw Error('Elige un tamaño incluido en scope')
 const size=(requested??draft.findings.find(f=>f.selector===region)?.viewport)?.match(/\d+×\d+/)?.[0]
 if(size&&!draft.scope?.some(v=>v.match(/\d+×\d+/)?.[0]===size))throw Error('Elige un tamaño incluido en scope')
 const [width,height]=size?size.split('×').map(Number):[]
 const frame=size?{...draft.frame,width,height}:draft.frame
 return {...claim(draft),frame,region,start,size}
}

export async function inspect(w,reservation){
 const {draft,ticket,region,frame,start,size}=reservation
 const {id}=draft
 return measured(w,reservation,async()=>{
   const report=await w.inspectDraft(draft.input.html,frame,{signal:draft.controller.signal,viewport:size?undefined:draft.input.viewport,onlyShot:true,
     multiDevice:false,automatic:{budget:1,width:1024,region}})
   const shot=report.screenshots[0]
   if(!shot||!shot.region)throw Error('No se encontró una zona visible con ese selector')
   const data=await w.screenshotData(shot)
   return {shot,data}
 },({shot,data})=>{
   draft.stats.auditMs+=Date.now()-start
   draft.stats.images++
   draft.left--
   draft.looked=true
   return {content:[text({id,ticket,region,view:shot.label,remaining:draft.left,passesLeft:3-draft.pass,
     next:'Inspección utilizada. Examina la captura. Usa finish si está resuelto o informa de los pendientes.'+
       (draft.pass<3?' Si detectas un fallo, corrígelo con patch y revisa el resultado.':'')}),
     {type:'image',mimeType:'image/webp',data}]}
 })
}
