import test from 'node:test'
import assert from 'node:assert/strict'
import {closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {verifyFrame} from './verify.mjs'
import {dependencies} from './kit.mjs'
import {applyChanges} from './review.mjs'
import {actionRepair} from './repairs/actions.mjs'

test.after(closeCaptureBrowser)
const requirements={interactions:[{action:'click',selector:'#details',expect:'#price',visible:true}]}
const button='<button type="button" id="details">Ver precio</button>'
const panel='<aside id="price" hidden>Tarifa mensual</aside>'
const plain=button+panel
const page=body=>'<!doctype html><html><head></head><body>'+body+'</body></html>'
async function inspect(html,req){
 const p={id:'action',width:820,height:650,interactive:true}
 return verifyFrame({p,html,preview:html,exported:async()=>html,req:dependencies(html,req)})
}
async function repair(body,kind,req=requirements){
 const html=page(body)
 const first=await inspect(html,req)
 assert.equal(first.findings.length,2)
 assert.ok(first.findings.every(f=>f.disclosure?.kind===kind),JSON.stringify(first.findings))
 const suggested=actionRepair(html,req,first.findings)
 assert.deepEqual(suggested.targets,['#details','#price'])
 const fixed=applyChanges(html,suggested.patches)
 const after=await inspect(fixed,req)
 assert.deepEqual(after.findings,[])
 assert.ok(after.summary.verified>=2)
 return fixed
}

test('Conecta solo un panel existente con su botón y mantiene apertura y cierre accesibles',async()=>{
 const fixed=await repair(plain,'disclose')
 assert.match(fixed,/aria-controls="price" aria-expanded="false"/)
 assert.ok(fixed.includes(panel))
 const toggle=await inspect(fixed,{})
 assert.equal(toggle.summary.verified,2)
})

test('Con un destino declarado conserva el hover decorativo y un reloj independiente al conectar el clic',async()=>{
 const hover=plain.replace('type="button"','onmouseover="this.className=\'destacado\'"')
 const clock='<time id="seg">0</time><script>setInterval(()=>document.getElementById("seg").textContent++,100)</script>'
 const first=await repair(hover,'disclose')
 assert.match(first,/onmouseover="this.className='destacado'"/)
 const second=await repair(plain+clock,'disclose')
 assert.ok(second.includes(clock))
 const auto=plain.replace('type="button"','aria-controls="price" aria-expanded="false"')+clock
 const result=await repair(auto,'disclose',{})
 assert.ok(result.includes(clock))
})

test('Un panel abierto que sigue transparente conserva su evento y los demás estilos',async()=>{
 const show=button.replace('type="button"','onclick="price.hidden=false"')
 const fixed=await repair(show+panel.replace(' hidden',' hidden style="padding:15px; opacity: 0.0; color:black"'),'opacity')
 assert.ok(fixed.includes(show))
 assert.ok(fixed.includes('padding:15px; opacity: 1; color:black'))
})

test('Corrige solo el diálogo que abre y sigue transparente, con dos clics comprobados',async()=>{
 const control='<button id="details" aria-controls="price" aria-expanded="false" onclick="price.open=!price.open;this.ariaExpanded=String(price.open)">Precio</button>'
 const fixed=await repair(control+'<dialog id="price" style="opacity:0">Tarifa mensual</dialog>','opacity',{})
 assert.ok(fixed.includes(control))
 assert.match(fixed,/<dialog id="price" style="opacity:1">/)
})

test('Una asignación contraria al estado expandido puede repararse sin sustituir el listener',async()=>{
 const body=button.replace('type="button"','aria-controls="price" aria-expanded="false"')+panel+
  `<script>document.getElementById("details").addEventListener("click", function () {
    document.querySelector('#price').hidden = true;
    this.setAttribute('aria-expanded', 'true');
  });</script>`
 const fixed=await repair(body,'sync')
 assert.equal(fixed,page(body.replace('hidden = true','hidden = false')))
})

const findings=(kind='disclose',target='#price')=>['Player','HTML'].map(mode=>({
 mode,category:'integration',status:'failed',selector:'#details',check:'click #details',disclosure:{kind,target}
}))
test('Descarta evidencia ambigua y evita handlers preexistentes, formularios y destinos sin contrato',()=>{
 const hints=findings()
 for(const html of [
   plain+panel,
   '<form>'+plain+'</form>',
   plain+'<script>document.addEventListener("click",handler)</script>',
   plain.replace('type="button"','onmouseenter="confirmar()"'),
   plain+'<script>setInterval(()=>price.textContent++,100)</script>',
   plain+'<p id="c">0</p><script>setInterval(()=>c.textContent++,100);details.onclick=another</script>',
   plain.replace('type="button"','onclick="other()"'),
   plain.replace('type="button"','id="extra"'),
   plain.replace('type="button"','aria-controls="unrelated"'),
   plain.replace(' hidden',''),
   '<button id="details">Comprar</button>'
 ])assert.equal(actionRepair(page(html),requirements,hints),undefined)
 assert.equal(actionRepair(page(plain),{},hints),undefined)
 assert.equal(actionRepair(page(plain),requirements,hints.slice(0,1)),undefined)
 assert.equal(actionRepair(page(plain),requirements,[hints[0],findings('opacity')[1]]),undefined)
 assert.equal(actionRepair(page(plain),requirements,findings('disclose','#price\'"><script>')),undefined)
 const uncertain=plain.replace('type="button"','aria-controls="price" aria-expanded="false"')+
  `<script>document.querySelector('#details').addEventListener('click',function(){if(!allowed)return;document.querySelector('#price').hidden=true;this.setAttribute('aria-expanded','true')})</script>`
 assert.equal(actionRepair(page(uncertain),requirements,findings('sync')),undefined)
})
