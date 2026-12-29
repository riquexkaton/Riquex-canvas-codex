import assert from 'node:assert/strict'

// --complex 50 uses real storage, duplication, the inspector bridge and captures.
// No remote assets or user workspaces are involved.
export async function dashboard(size,distinct=true,conversation='complex-'+size){
 const {workspace}=await import('../core.mjs')
 const w=await workspace(conversation)
 const repeat=(n,make)=>Array.from({length:n},(_,i)=>make(i)).join('')
 const chart=i=>'<svg viewBox="0 0 300 88">'+repeat(100,j=>
   '<rect x="'+j*3+'" y="'+Math.round(38+26*Math.sin(j*.12+i)+11*Math.cos(j*i))+'" width="2" height="88" fill="currentColor"/>')+'</svg>'
 const html=`<!doctype html><html lang="es"><head><style>
   body{margin:0;padding:36px;font:16px system-ui;background:#f3f5f7;color:#122841}
   header,main,article{display:flex;gap:18px;align-items:center}header{justify-content:space-between}
   button,section,article{background:white;border:0;border-radius:16px;padding:18px;box-shadow:0 4px 16px #0b22330d}
   main{display:grid;grid-template-columns:repeat(3,1fr)}section b{display:block;font-size:27px;margin:8px 0}
   svg{width:100%;color:#167261}section:nth-child(2n) svg{color:#405fb7}
   article{margin:12px 0}article span{flex:1}i{background:#daf4e8;border-radius:16px;padding:5px 10px}
   footer{display:flex;gap:2px}em{width:4px;background:#587be0;border-radius:4px;align-self:end}
   .compact article{padding:7px}button:hover{background:#c9d9ff}
   </style></head><body><header><h1>Actividad comercial</h1><button onclick="document.body.classList.toggle('compact')">Compactar filas</button></header>
   <main>${repeat(6,i=>'<section>'+['Pedidos','Visitas','Ingresos','Clientes','Envíos','Altas'][i]+'<b>'+(3621+i*317)+'</b>'+chart(i)+'</section>')}</main>
   <h2>Últimos pedidos</h2>${repeat(160,i=>'<article><strong>RQ-'+(1000+i)+'</strong><span>Pedido '+(i+1)+'</span><i>Enviado</i><footer>'+
     repeat(16,j=>'<em style="height:'+(4+(j+3)*(i+2)%24)+'px"></em>')+'</footer><b>'+(85+i)+' €</b><button>Detalles</button></article>')}
   </body></html>`
 const source=await w.save({title:'Actividad',html,interactive:true})
 const moves=[]
 for(let i=0;i<size;i++){
   const frame=i?(await w.request('api/prototypes/'+source.id+'/duplicate','POST',{title:'Actividad '+i})).data:source
   moves.push({id:frame.id,x:i%10*(source.width+100),y:Math.floor(i/10)*(source.height+100)})
 }
 assert.deepEqual((await w.request('api/positions','PATCH',{moves})).data.failed,[])
 assert.equal((await w.state()).prototypes.length,size)
 assert.equal(await w.html(moves.at(-1).id),html)
 if(distinct)for(const [i,move] of moves.entries()){
   if(i)await w.save({id:move.id,html:html.replace('Actividad comercial</h1>','Actividad comercial '+i+'</h1>').replace('#f3f5f7','hsl('+(i*16)+' 34% 94%)')})
 }
 assert.equal(new Set(await Promise.all(moves.map(move=>w.html(move.id)))).size,distinct?size:1)
 w.focus=null
 return {w,id:source.id,moves}
}
