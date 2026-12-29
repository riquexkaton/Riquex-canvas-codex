// Completely synthetic. Data is regenerated locally, including the raster.
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {crc32,deflateSync} from 'node:zlib'

const hash=(data,algorithm='sha256')=>createHash(algorithm).update(data).digest('base64')
const page=(body,head='')=>'<!doctype html><html lang="es"><head><title>Estudio</title>'+head+'</head><body>'+body+'</body></html>'
function png(size){
 const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
 const chunk=(type,bytes)=>{
   const data=Buffer.concat([Buffer.from(type),bytes])
   return Buffer.concat([word(bytes.length),data,word(crc32(data))])
 }
 const header=Buffer.concat([word(size),word(size),Buffer.from([8,2,0,0,0])])
 const rows=Buffer.alloc(size*(1+3*size))
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=y*(1+3*size)+1+3*x
   rows.set([2*x,2*y,(x*y)%255],i)
 }
 return 'data:image/png;base64,'+Buffer.concat([
   Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))
 ]).toString('base64')
}

export const photo=png(120)
export const titleChange={before:'<title>',after:'<title>Edición de hoy · '}
const source='document.getElementById("sede").textContent="Valencia";'
const labelled=page('<span id="sede">Oficina</span><script id="inicio">'+source+'</script>')
const external=' src="https://example.invalid/local.js" integrity="sha256-'+hash(source)+'">'
const font=family=>page('<h1 id="marca">Atelier</h1><script>document.getElementById("marca").style.fontFamily="'+family+'";</script>')
const action=' onclick="document.getElementById(\'detalles\').showModal()"'
const clock='<p id="segundos">0</p><script>setInterval(()=>document.getElementById("segundos").textContent++,500)</script>'
const hover=' onmouseover="this.className=\'activo\'"'
const button=(event='',extra='')=>page('<button id="ficha"'+event+action+'>Más información</button><dialog id="detalles">Horario de apertura</dialog>'+extra)
export const edits=[
 ['imagen',page('<img id="imagen" src="'+photo+'" alt="Muestra de color">'),photo,'data:image/png;base64,AAAA','broken-media'],
 ['tipografia',font('monospace'),'"monospace";','"TallerImpreso923, monospace";','integration'],
 ['puntero',button(hover),action,'','integration'],
 ['contador',button('',clock),action,'','integration'],
 ['script',labelled,'>'+source,external,'integration'],
 ['inicio',labelled,source,'throw Error("No se pudo iniciar")','console']
]

const disclose=(event='',extra='')=>page('<button id="info" aria-controls="lista" aria-expanded="false"'+event+
 '>Servicios</button><aside id="lista" hidden>Horario y contacto</aside>'+extra)
const gsap=readFileSync(new URL('../../packages/prototype-kit/dist/gsap.min.js',import.meta.url))
export const hints=[
 ['imagen',page('<img id="muestra" src="data:image/png;base64,AAAA" alt="Muestra" data-src="'+png(12)+'">')],
 ['fuente',font('TallerImpreso923, monospace')],
 ['puntero',disclose(hover)],
 ['contador',disclose('',clock)],
 ['inicializacion',page('<p id="sede"></p>','<script>'+source+'</script>')],
 ['dependencia',page('<h1 id="titulo">Agenda</h1><script src="https://example.invalid/gsap.min.js" integrity="sha384-'+
   hash(gsap,'sha384')+'"></script><script>gsap.from("#titulo",{y:12,duration:.4})</script>'),{libraries:['gsap'],motionTarget:'#titulo'}]
]

export const failures=[
 ['fuente',page('<h1 id="t">Mi marca</h1><script>document.getElementById("t").style.fontFamily="TipoMarca943,serif"</script>'),'integration','Quiero la fuente TipoMarca943 en el título'],
 ['imagen',page('<img id="p" alt="Portada" src="data:image/png;base64,AAAA" data-src="data:image/png;base64,'+'A'.repeat(96)+'">'),'broken-media'],
 ['destino',page('<button id="b" aria-controls="menu">Servicios</button><aside id="menu" hidden>Uno</aside><aside id="menu" hidden>Dos</aside>'),'integration'],
 ['tapado',page('<button id="b">Pagar</button><div style="position:fixed;inset:0;background:white"></div>'),'integration'],
 ['integridad',page('<h1>Portada</h1><script src="https://example.invalid/gsap@3.13.0/dist/gsap.min.js" integrity="sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="></script><script>gsap.from("h1",{opacity:0})</script>'),'integration'],
 ['referencia',page('<p class="destino">Texto</p>','<script>document.querySelector(".destino").textContent="Prueba"</script>'),'console']
]
