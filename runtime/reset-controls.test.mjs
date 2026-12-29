import assert from 'node:assert/strict'
import test from 'node:test'
import {acquireSharedBrowser,closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
import {observeReset} from './verification/controls/reset.mjs'
import {decideReset} from './verification/controls/decision.mjs'

test.after(closeCaptureBrowser)

const page=(body,head='')=>'<!doctype html><html lang="es"><head>'+head+'</head><body>'+body+'</body></html>'

const doc=(input,handler,reset='Restablecer valores')=>page('<div>'+input+'<button id="restore" onclick="'+handler+'">'+reset+'</button></div>')
const slider='<input id="level" type="range" min="0" max="100" value="30">'
const dirty=slider+'<script>level.value=80</script>'
const pending='<select id="vehicle"><option value="">Todos</option><option selected>Ford</option></select>'
const initial=pending.replace(' selected','')
const fake="this.textContent='Listo'"
const clear="document.querySelector('select').selectedIndex=0"
const real='level.value=level.defaultValue'
const filters='Limpiar filtros'
const cases=[
 ['rango',doc(slider,real),true],
 ['rango-falso',doc(slider,fake),false],
 ['rango-modificado',doc(dirty,real),true],
 ['rango-modificado-falso',doc(dirty,fake),false],
 ['rango-tardio',doc(slider,'setTimeout(()=>'+real+',80)'),true],
 ['rango-sin-valor',doc('<input type="range" id="level">','level.value=50'),true],
 ['rango-reemplazado',doc(slider,'level.outerHTML=level.outerHTML'),false],
 ['filtro',doc(initial,clear,filters),true],
 ['filtro-falso',doc(initial,fake,filters),false],
 ['filtro-seleccionado',doc(pending,clear,filters),true],
 ['filtro-seleccionado-falso',doc(pending,fake,filters),false],
 ['filtro-incompleto',doc(pending+pending.replace('vehicle','marca'),clear,filters),false],
 ['filtro-ausente',doc('',fake,filters),false]
]

// The original predicate and the new decision share the same click and DOM handles.
for(const [name,html,expected] of cases)test('Restablecer · '+name,async()=>{
  const browser=await acquireSharedBrowser()
  const page=await browser.newPage()
  try{
    await page.setContent(html)
    await page.evaluate(()=>{
      window.__rqTrace={visible:n=>!!n.getClientRects().length}
      window.clicks=0
      document.addEventListener('click',()=>window.clicks++,true)
    })
    const result=await observeReset(page.mainFrame(),page.locator('#restore'),name.startsWith('filtro'))
    const original=result.changedAtClick&&result.settled&&result.fields.every(f=>f.connected&&f.visible&&f.restored)
    const code=decideReset(result)
    assert.equal(original,expected)
    assert.equal(code==='control.reset.verified',original)
    assert.equal(await page.evaluate(()=>window.clicks),name==='filtro-ausente'?0:1)
    if(name==='filtro-ausente')assert.equal(code,'control.reset.missing')
    if(name==='rango-reemplazado')assert.equal(code,'control.reset.replaced')
    if(name==='filtro-incompleto')assert.equal(code,'control.reset.incomplete')
  }finally{await page.close()}
})
