import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dependencies,prepare,requirementsFromPrompt} from './kit.mjs'

test('Incluye la fuente del editor de formato al preparar el HTML portátil',()=>{
 const html='<p style="font-family: &quot;Google Sans Flex&quot; !important;">Texto</p>'
 assert.deepEqual(dependencies(html).fonts,[{family:'Google Sans Flex',auto:true}])
 const rendered=prepare(html,'editor')
 assert.ok(rendered.includes(html))
 assert.match(rendered,/<style data-rq-font="Google Sans Flex">[\s\S]*?url\(data:font\/woff2;base64,/)
})

test('Interpreta las comillas de los atributos sin decodificar CSS en bloques style',()=>{
 for(const quote of ['&quot;','&apos;','&#34;','&#039;','&#x22;','&#X27;']){
   const html='<p style = "font-family:'+quote+'Google Sans Code'+quote+'">Código</p>'
   assert.deepEqual(dependencies(html).fonts,[{family:'Google Sans Code',auto:true}])
 }
 assert.deepEqual(dependencies('<style>p{font-family:&quot;Inter&quot;}</style>').fonts,[])
})

test('Las reservas de la pila se incorporan sin convertirse en requisitos del usuario',()=>{
 const html='<style>:root{--titles: "Inter Tight", Inter, sans-serif}h1{font-family:var(--titles)}p{font:500 18px/1.5 Manrope,serif}</style>'
 const requested={family:'Manrope',selector:'p',weight:500,source:'variable'}
 const req={fonts:[requested]}
 const found=dependencies(html,req)
 assert.deepEqual(found.fonts,[requested,{family:'Inter',auto:true}])
 assert.deepEqual(req.fonts,[requested])
 assert.deepEqual(dependencies(html,found).fonts,found.fonts)
})

test('No empaqueta Inter por un nombre parecido, un comentario o una cadena de script',()=>{
 const html='<style>/*h1{font-family:Inter}*/ p{font-family:"Inter Tight"}h1{font:600 1em Inter Tight}</style>'+
   '<span style="font-family: Inter-Tight">Inter</span><script>const txt=\'<p style="font-family:Inter">\'</script>'
 assert.deepEqual(dependencies(html).fonts,[])
 assert.doesNotMatch(prepare(html,'tight'),/data-rq-font/)
})

test('Una familia compuesta conserva el nombre completo y no solicita descargar el prefijo',()=>{
 for(const family of ['Roboto Mono','Roboto Slab','Inter Tight','Playfair Display SC']){
   for(const name of [family,'"'+family+'"','“'+family+'”',family.toLowerCase()]){
     assert.deepEqual(requirementsFromPrompt('Usa la fuente '+name+' para el título').fonts,[{family}])
   }
 }
 assert.deepEqual(requirementsFromPrompt('fuente "Roboto Privada"').fonts,[{family:'Roboto Privada'}])
 assert.deepEqual(requirementsFromPrompt('fuente Roboto  Mono').fonts,[{family:'Roboto Mono'}])
 assert.deepEqual(requirementsFromPrompt('fuente " Roboto "').fonts,[{family:'Roboto'}])
 assert.deepEqual(requirementsFromPrompt('fuente Roboto-Mono').fonts,undefined)
})

test('Conserva las peticiones exactas de familias públicas y del kit',()=>{
 assert.deepEqual(requirementsFromPrompt('fuente Roboto y tipografía “DM Sans”').fonts,
   [{family:'Roboto',source:'fontsource'},{family:'DM Sans',source:'fontsource'}])
 assert.deepEqual(requirementsFromPrompt('GSAP, Lenis y Manrope responsive').fonts,[{family:'Manrope'}])
 assert.deepEqual(requirementsFromPrompt('fuente "Inter" e Inter').fonts,[{family:'Inter'}])
})
