import {writeHtml} from './save.mjs'

export async function saveFormat(w,id,{html,originalHtml}){
 if(typeof html!=='string'||!html.trim())throw Error('HTML inválido')
 if(typeof originalHtml!=='string')return {conflict:true}
 const saved=await writeHtml(w,id,html,undefined,{originalHtml,ready:true})
 return saved?{saved:true}:{conflict:true}
}
