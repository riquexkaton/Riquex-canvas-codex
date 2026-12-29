// Independent page examples designed without consulting the engine or its tests.
const defects=[],controls=[]
function example(id,title,css,body,category,before,after,requirements={},signal){
 const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>'+css+'</style></head><body>'+body+'</body></html>'
 if(category&&html.split(before).length!==2)throw Error('Ambiguous fixture '+id)
 ;(category?defects:controls).push({id,html,category,before,after,requirements,signal})
}
const interaction={interactions:[{selector:'#go',expect:'#result',action:'click',visible:true}]}
const responsive={responsive:true}
const type=family=>({fonts:[{family,selector:'h1',weight:700}]})
example('contraste-aviso-entrega','Seguimiento del pedido',
 'body{margin:0;background:#f0f4f8;color:#183249;font:17px/1.5 Arial,sans-serif}main{max-width:560px;margin:32px auto;padding:24px;background:#fff}h1{font-size:28px;margin:0 0 12px}.aviso{color:#b7c1cb}',
 '<main><h1>Tu pedido está en camino</h1><p>El paquete salió del almacén esta mañana.</p><p class="aviso">Recuerda presentar tu documento de identidad al recibirlo.</p></main>',
 'contrast','.aviso{color:#b7c1cb}','.aviso{color:#40576a}')
example('contraste-boton-reserva','Reserva de mesa',
 'body{margin:0;background:#fffaf1;color:#30291e;font:16px/1.6 Arial,sans-serif}main{max-width:480px;margin:auto;padding:28px}h1{font-size:28px}button{padding:14px 22px;border:0;border-radius:8px;background:#ffd479;color:#fff;font:700 16px Arial,sans-serif;cursor:pointer}',
 `<main><h1>Una mesa para dos</h1><p>Viernes a las 20:30 en la terraza interior.</p><button type="button" onclick="this.textContent='Reserva confirmada'">Confirmar reserva</button></main>`,
 'contrast','background:#ffd479;color:#fff','background:#ffd479;color:#382600')
example('recorte-instrucciones','Recogida en tienda',
 'body{margin:0;background:#f2f6f5;color:#153e36;font:16px/1.5 Arial,sans-serif}main{max-width:460px;margin:24px auto;padding:24px;background:#fff}h1{font-size:26px}.pasos{height:38px;overflow:hidden;line-height:26px}strong{display:block;margin-top:20px}',
 '<main><h1>Recoge tu compra</h1><p class="pasos">Entra por la puerta principal.<br>Sube a la primera planta.<br>Presenta el código de recogida en el mostrador.</p><strong>Código de recogida 8352</strong></main>',
 'clipping','.pasos{height:38px;overflow:hidden;line-height:26px}','.pasos{height:auto;overflow:visible;line-height:26px}')
example('desborde-agenda-movil','Agenda cultural',
 '*{box-sizing:border-box}body{margin:0;background:#fff;color:#24243c;font:16px/1.5 Arial,sans-serif}main{max-width:920px;margin:auto;padding:20px}h1{font-size:28px}.agenda{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;min-width:720px}article{padding:18px;background:#eeeffb;border-radius:12px}h2{font-size:20px}@media(max-width:600px){.agenda{grid-template-columns:1fr}}',
 '<main><h1>Este fin de semana</h1><div class="agenda"><article><h2>Taller de cerámica</h2><p>Sábado a las 11:00 en el museo municipal.</p></article><article><h2>Paseo por el jardín</h2><p>Domingo a las 10:00 desde la fuente central.</p></article></div></main>',
 'overflow','gap:16px;min-width:720px','gap:16px;min-width:0',responsive)
example('seccion-oculta-tarifas-movil','Visita al acuario',
 'body{margin:0;color:#11354b;background:#fff;font:17px/1.5 Arial,sans-serif}main{max-width:760px;margin:auto;padding:24px}h1{font-size:30px}h2{font-size:22px}section{padding:16px 20px;margin:16px 0;background:#e8f6fc}@media(max-width:640px){main{padding:16px}#tarifas{display:none}}',
 '<main><h1>Visita al acuario</h1><section id="horarios"><h2>Horario de apertura</h2><p>De martes a domingo, de 10:00 a 18:00.</p></section><section id="tarifas"><h2>Precios de entrada</h2><p>Entrada general de 12 euros y reducida de 6 euros.</p><p>Los menores de cuatro años entran gratis.</p></section></main>',
 'hidden-section','#tarifas{display:none}','#tarifas{display:block}',responsive,'#tarifas')
example('kit-inter-titular','Resumen mensual',
 'body{margin:0;background:#f8f9fc;color:#172c45;font:16px/1.6 Inter,Arial,sans-serif}main{max-width:650px;margin:auto;padding:28px}h1{font-family:Georgia,serif;font-size:32px;font-weight:700;line-height:1.2}article{padding:20px;background:#e6f3ec}strong{font-size:24px}',
 '<main><h1>Tu ahorro de marzo</h1><article><strong>248 euros</strong><p>Has alcanzado el objetivo de ahorro que fijaste al comenzar el mes.</p></article></main>',
 'integration','h1{font-family:Georgia,serif;','h1{font-family:Inter,Arial,sans-serif;',type('Inter'),'Inter')
example('kit-manrope-peso','Escuela de fotografía',
 'body{margin:0;background:#f9f5ee;color:#302c26;font:17px/1.55 Arial,sans-serif}main{max-width:680px;margin:auto;padding:26px}h1{font-family:Manrope,Arial,sans-serif;font-weight:400;font-size:32px;line-height:1.2}p{max-width:48ch}',
 '<main><h1>Fotografía con luz natural</h1><p>Aprende a observar la dirección de la luz y a elegir el mejor momento para hacer un retrato.</p><p>El próximo curso comienza el 12 de abril.</p></main>',
 'integration','font-family:Manrope,Arial,sans-serif;font-weight:400','font-family:Manrope,Arial,sans-serif;font-weight:700',type('Manrope'),'Manrope')
example('interaccion-detalle-factura','Factura de abril',
 'body{margin:0;color:#203449;background:#fff;font:16px/1.6 Arial,sans-serif}main{max-width:540px;margin:auto;padding:24px}h1{font-size:28px}button{background:#164b7a;color:#fff;font:inherit;padding:12px 18px;border:0;border-radius:6px;cursor:pointer}#result{padding:16px;background:#edf4f9;margin-top:16px}',
 `<main><h1>Factura de abril</h1><p>Total de 42 euros.</p><button type="button" id="go" aria-controls="result" aria-expanded="false">Ver desglose</button><div id="result" hidden>Cuota mensual de 35 euros e impuestos de 7 euros.</div></main><script>document.querySelector('#go').addEventListener('click',function(){document.querySelector('#result').hidden=true;this.setAttribute('aria-expanded','true')})</script>`,
 'integration',"document.querySelector('#result').hidden=true","document.querySelector('#result').hidden=false",interaction,'#go')
example('sano-aviso-oscuro','Estado del servicio',
 'body{margin:0;background:#101f30;color:#f5f8fc;font:17px/1.6 Arial,sans-serif}main{max-width:600px;margin:auto;padding:24px}h1{font-size:28px;line-height:1.25}.estado{color:#a4f5ce;font-weight:700}.detalle{color:#cfdded}',
 '<main><h1>Estado del servicio</h1><p class="estado">Todos los servicios funcionan con normalidad.</p><p class="detalle">La última comprobación se realizó hace cinco minutos.</p></main>')
example('sano-cuadricula-adaptable','Bibliotecas de barrio',
 '*{box-sizing:border-box}body{margin:0;background:#faf9f6;color:#282b25;font:16px/1.55 Arial,sans-serif}main{max-width:860px;margin:auto;padding:20px}h1{font-size:28px;line-height:1.25}.sedes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}article{background:#e9eee2;padding:18px}h2{font-size:20px}@media(max-width:620px){.sedes{grid-template-columns:1fr}}',
 '<main><h1>Bibliotecas de barrio</h1><div class="sedes"><article><h2>Biblioteca del Parque</h2><p>Calle del Roble, 18. Abre de lunes a viernes.</p></article><article><h2>Biblioteca del Puerto</h2><p>Plaza del Mar, 7. Abre también los sábados.</p></article></div></main>',null,null,null,responsive)
example('sano-desplegable-direccion','Punto de encuentro',
 'body{margin:0;background:#fff;color:#252c3f;font:16px/1.6 Arial,sans-serif}main{max-width:500px;margin:auto;padding:24px}h1{font-size:28px}button{background:#393c82;color:#fff;border:0;border-radius:6px;padding:12px 20px;font:inherit;cursor:pointer}button:focus-visible{outline:3px solid #16194f;outline-offset:4px}#result{background:#eeeffc;padding:16px}',
 `<main><h1>Punto de encuentro</h1><p>La visita guiada comienza a las 10:30.</p><button type="button" id="go" aria-expanded="false" aria-controls="result">Mostrar dirección</button><p id="result" hidden>Plaza de la Estación, frente a la oficina de turismo.</p></main><script>document.querySelector('#go').addEventListener('click',function(){const panel=document.querySelector('#result');panel.hidden=!panel.hidden;this.setAttribute('aria-expanded',String(!panel.hidden));this.textContent=panel.hidden?'Mostrar dirección':'Ocultar dirección'})</script>`,null,null,null,interaction)
example('sano-texto-largo-fluido','Guía de inscripción',
 'body{margin:0;background:#f3f6fa;color:#1d3347;font:17px/1.6 Arial,sans-serif}main{max-width:640px;margin:auto;padding:20px}article{padding:20px;background:#fff;border-radius:12px;overflow:hidden}h1{font-size:clamp(24px,4vw,34px);line-height:1.25;margin-top:0}p{overflow-wrap:anywhere}a{color:#134e84}',
 '<main><article><h1>Cómo completar tu inscripción en las jornadas de formación</h1><p>Prepara tu documento de identidad y una dirección de correo electrónico que consultes con frecuencia.</p><p>Para resolver dudas escribe a <a href="mailto:inscripciones.formacion@example.org">inscripciones.formacion@example.org</a>.</p></article></main>',null,null,null,responsive)
export {defects,controls}
