// Fixed inputs for the before/after MCP audit. Only the runner knows the
// reference edits. The server receives a draft, then a patch if it found the
// intended defect. Keep controls independent from the broken examples.
const page=(body,css='')=>'<!doctype html><html lang="es"><head><meta charset="utf-8"><style>body{margin:0;background:#fff;color:#111}'+css+'</style></head><body>'+body+'</body></html>'
const defects=[],controls=[]
function defect(id,category,html,before,after,requirements={},signal){
 if(html.split(before).length!==2)throw Error('Ambiguous fixture '+id)
 defects.push({id,category,html,before,after,requirements,signal})
}
const clean=(id,html,requirements={})=>controls.push({id,html,requirements})
const click={interactions:[{selector:'#go',action:'click',expect:'#tray'}]}
const inter={fonts:[{family:'Inter',weight:700,selector:'h2'}]}
const type='h2{font:700 30px Inter,sans-serif}'
const two='<h2>Portada</h2><h2 id="otro">Archivo</h2>'

defect('contrast-text','contrast',page('<p id="precio">Precio mensual</p>','#precio{color:#ddd}'),'#ddd','#222')
defect('contrast-box','contrast',page('<div id="aviso">Cantidad pendiente</div>','#aviso{color:#eee}'),'#eee','#222')
defect('contrast-span','contrast',page('<p>Envío <span id="dias">en dos días</span></p>','#dias{color:#ddd}'),'#ddd','#222')
defect('contrast-dark','contrast',page('<p id="nota">Resumen de operaciones</p>','#nota{background:#111;color:#333}'),'#333','#eee')
defect('contrast-opacity','contrast',page('<p id="ley">Información legal</p>','#ley{opacity:.13}'),'opacity:.13','opacity:1')
defect('contrast-alpha','contrast',page('<p id="pie">Condiciones de venta</p>','#pie{color:rgb(0 0 0 / 10%)}'),'10%','90%')
defect('clip-line','clipping',page('<p id="envio">Entrega gratuita a domicilio</p>','#envio{width:80px;white-space:nowrap;overflow:hidden}'),'nowrap','normal')
defect('clip-parent','clipping',page('<div id="caja"><p>Texto de suscripción mensual</p></div>','#caja{width:86px;overflow:hidden}p{margin:0;white-space:nowrap}'),'nowrap','normal')
defect('offscreen','overflow',page('<main id="tarifas">Tarifas para estudios</main>','#tarifas{width:1870px}'),'1870px','100%')
defect('responsive','overflow',page('<main id="planes">Planes para empresas</main>','@media(max-width:500px){#planes{width:650px}}'),'650px','100%')
defect('invisible','hidden-section',page('<section id="oferta">Ofertas de temporada</section>','#oferta{opacity:0}'),'opacity:0','opacity:1')
defect('invisible-parent','hidden-section',page('<div style="opacity:0"><section id="oferta">Ofertas de temporada</section></div>'),'opacity:0','opacity:1')
defect('image','broken-media',page('<img id="foto" alt="Muestra" src="data:image/png;base64,AAAA">'),
 'data:image/png;base64,AAAA','data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>'))

defect('type-all','integration',page('<h2>Archivo</h2>','h2{font:700 30px Arial}'),'Arial','Inter',inter,'Inter 700')
defect('type-second','integration',page(two,type+'#otro{font-family:Arial,Inter}'),'Arial,Inter','Inter',inter,'Inter 700')
defect('type-weight','integration',page(two,type+'#otro{font-weight:400}'),'weight:400','weight:700',inter,'Inter 700')
defect('type-fragment','integration',page('<h2>Ideas <span id="arte">de arte</span></h2>',type+'#arte{font-family:Arial}'),'Arial','Inter',inter,'Inter 700')
defect('type-dynamic','integration',page('<p>Portada</p><script>document.querySelector("p").style.setProperty("font-family","Ficticia817,serif")</script>'),'Ficticia817,serif','serif',{},'Ficticia817')
defect('dead','integration',page('<button id="go">Reservar</button><aside id="tray" hidden>Resumen</aside>'),'id="go"','id="go" onclick="tray.hidden=false"',click,'#go')
defect('click-opacity','integration',page('<button id="go" onclick="tray.hidden=false">Abrir</button><aside id="tray" hidden style="opacity:0">Resumen</aside>'),'opacity:0','opacity:1',click,'#go')
defect('hover-only','integration',page('<button id="go" onmouseover="this.className=\'hot\'">Comprar</button>'),'id="go"','id="go" onclick="this.textContent=\'Añadido\'"',{},'#go')
defect('clock-only','integration',page('<button id="go">Comprar</button><p id="tick">0</p><script>setInterval(()=>tick.textContent++,20)</script>'),'id="go"','id="go" onclick="this.textContent=\'Añadido\'"',{},'#go')
defect('dialog-opacity','integration',page('<button id="go" aria-controls="tray" aria-expanded="false" onclick="tray.open=!tray.open;this.ariaExpanded=String(tray.open)">Abrir</button><dialog id="tray" style="opacity:0">Panel</dialog>'),'opacity:0','opacity:1',{},'#go')
defect('reduced-motion','integration',page('<h1 id="titulo">Trabajos</h1>','h1{animation:none}@media(prefers-reduced-motion:reduce){h1{visibility:hidden}}'),'visibility:hidden','visibility:visible',{motionTarget:'#titulo'},'Movimiento reducido')
defect('gsap','integration',page('<h1 id="titulo">Estudio</h1><script>void gsap</script>'),'void gsap','gsap.from("h1",{y:25,duration:.35})',{libraries:['gsap'],motionTarget:'#titulo'},'GSAP')
defect('script','integration',page('<h1>Catálogo</h1><script src="https://example.invalid/label.js"></script>'),'<script src="https://example.invalid/label.js"></script>','<script>document.title="Catálogo"</script>',{},'Script externo')
defect('console','console',page('<h1>Cuenta</h1><script>throw Error("Fallo del inicio")</script>'),'throw Error("Fallo del inicio")','document.title="Cuenta"')

clean('plain',page('<main><h1>Archivo</h1><p>Contenido legible</p></main>'))
clean('nested-color',page('<p style="color:#eee"><span style="color:black">Texto negro legible</span></p>'))
clean('template',page('<h1>Noticias</h1><div hidden><img src="data:image/png;base64,AAAA"><section>Sección alternativa oculta</section></div>'))
clean('contents',page('<main style="display:contents"><h1>Sección del catálogo</h1></main>'))
clean('line-clamp',page('<p style="width:80px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden">Descripción del producto mensual</p>'))
clean('ellipsis',page('<p style="width:80px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap">Inventario de febrero</p>'))
clean('system-font',page('<h2 style="font-family:system-ui,sans-serif">Ejemplo</h2>'),{fonts:[{family:'system-ui',selector:'h2'}]})
clean('inter-headings',page(two,type),inter)
clean('drawer',page('<button id="go" onclick="tray.hidden=false">Ver</button><aside id="tray" hidden>Resumen</aside>'),click)
clean('opacity-open',page('<button id="go" onclick="tray.style.opacity=1">Ver</button><aside id="tray" style="opacity:0">Resumen</aside>'),click)
clean('opacity-close',page('<button id="go" onclick="tray.style.opacity=0">Cerrar</button><aside id="tray">Resumen</aside>'),{interactions:[{...click.interactions[0],visible:false}]})
clean('gsap-ok',page('<h1>Agenda</h1><script>gsap.from("h1",{y:18,duration:.32})</script>'),{libraries:['gsap']})

// Reservation only. No external downloads or calls to a text generation service.
const prompts=[
 ['kit','Usa GSAP, Lenis y Manrope responsive',['gsap','lenis','Manrope','responsive']],
 ['compound','Usa la fuente Inter Tight para el título',['Inter Tight']],
 ['quotes','Usa la tipografía “Roboto Mono”',['Roboto Mono']],
 ['public','Usa la fuente Roboto',['Roboto']],
 ['components','Usa Three.js y Swiper',['three','swiper']],
 ['opt-out','Sin GSAP ni Lenis, usa Manrope',['Manrope']],
 ['negative-font','No uses la fuente Roboto, usa Inter',['Inter']],
 ['omit-responsive','Sin diseño responsive, solo escritorio',[]],
 ['negative-package','Evita Swiper y Anime.js. Usa GSAP',['gsap']],
 ['positive-after','Sin GSAP pero con Lenis',['lenis']],
 ['negative-quoted','Sin la tipografía "DM Sans", utiliza Manrope',['Manrope']],
 ['breakpoints','Diseño adaptable con Google Sans Flex',['Google Sans Flex','responsive']]
]
export {defects,controls,prompts}
