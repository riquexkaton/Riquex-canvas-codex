export function applyChanges(base,patches){
 if(!patches?.length||patches.length>24)throw Error('Se requieren de 1 a 24 cambios')
 const changes=patches.map(({before,after})=>{
   const start=base.indexOf(before)
   if(!before||start<0||start!==base.lastIndexOf(before)||typeof after!=='string')
     throw Error('El fragmento debe coincidir exactamente una vez')
   return {start,end:start+before.length,after}
 }).sort((a,b)=>b.start-a.start)
 let end=base.length,html=base
 for(const c of changes){
   if(c.end>end)throw Error('Los cambios se solapan')
   html=html.slice(0,c.start)+c.after+html.slice(c.end)
   end=c.start
 }
 if(!html.trim()||html===base)throw Error('El parche no produce un documento nuevo')
 return html
}
