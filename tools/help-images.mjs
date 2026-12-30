// Run after pnpm run build:node. Only synthetic workspace data is used.
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {recovery} from '../runtime/recovery.mjs'
import {acquireSharedBrowser,closeCaptureBrowser} from '../packages/server/dist/urlExtractor.js'
process.env.RIQUEX_CODEX_DATA=await mkdtemp(join(tmpdir(),'rq-help-'))
const {workspace}=await import('../runtime/core.mjs')
const w=await workspace('guia')
const out=fileURLToPath(new URL('../packages/canvas-ui/src/features/shell/help/',import.meta.url))
await mkdir(out,{recursive:true})
const html=`<!doctype html><html lang="es"><meta charset="utf-8">
<style>
*{box-sizing:border-box}
body{margin:0;background:#fbf8f1;color:#1e3835;font:21px system-ui}
nav,main{display:flex;justify-content:space-between;align-items:center;padding:32px 7%}
nav{font-weight:600}nav b{font-size:26px}
main{padding-top:5%;align-items:center}
h1{font:normal 100px/1 Georgia;letter-spacing:-4px;margin:0 0 24px}
p{margin:0 0 28px;max-width:408px;line-height:1.5}
button{font:inherit;font-weight:600;padding:18px 28px;border:0;border-radius:55px;background:#1e413c;color:white}
svg{width:44%;border-radius:20px}
</style><body>
<nav><b>Estudio</b><span>Inicio　 ·　 Proyectos　 ·　 Contacto</span></nav>
<main><div>
<h1>Estudio<br>creativo</h1><p>Diseñamos marcas y páginas web.</p><button>Ver proyectos</button>
</div>
<svg viewBox="0 0 480 480">
<path fill="#edd9bc" d="M0 0H480V480H0Z"/>
<circle cx="120" cy="120" r="120" fill="#d9694c"/>
<path fill="#1c4942" d="M240 0A240 240 0 0 1 480 240H240ZM0 480A240 240 0 0 1 240 240V480Z"/>
<path fill="#87ad9c" d="M240 240H480A240 240 0 0 1 240 480Z"/>
<circle cx="360" cy="120" r="52" fill="#fbf8f1"/>
<path fill="#fbf8f1" d="M120 480A120 120 0 0 1 240 360V480Z"/>
</svg></main></body></html>`

const frame=await w.save({title:'Página de inicio',html,interactive:true,viewport:'desktop'})
const panel=await readFile(new URL('../runtime/canvas.html',import.meta.url),'utf8')
const url=await recovery(w,panel)
const browser=await acquireSharedBrowser()
const page=await browser.newPage({viewport:{width:960,height:800},reducedMotion:'reduce'})
const session=await page.context().newCDPSession(page)
const screens={},spots={}
page.setDefaultTimeout(4000)
const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'})
const toggle=name=>page.getByRole('switch',{name,exact:true})
const text=value=>page.getByText(value,{exact:true})
const keyboard=page.keyboard
const settle=async()=>{
 await page.mouse.move(942,24)
 await page.evaluate(()=>document.fonts.ready)
 await page.waitForTimeout(840)
}
const capture=async(name,targets={})=>{
 await settle()
 for(const [key,item] of Object.entries(targets)){
   const elements=Array.isArray(item)?item:[item]
   const rects=await Promise.all(elements.map(el=>el.boundingBox()))
   if(rects.some(r=>!r||r.width<=0||r.height<=0))throw Error('No se ve '+key)
   const x=Math.min(...rects.map(r=>r.x)),y=Math.min(...rects.map(r=>r.y))
   const right=Math.max(...rects.map(r=>r.x+r.width)),bottom=Math.max(...rects.map(r=>r.y+r.height))
   if(x<0||y<0||right>960||bottom>800)throw Error('Fuera de área '+key+' '+[x,y,right,bottom])
   spots[key]=[name,...[x,y,right-x,bottom-y].map(v=>Math.round(v))]
 }
 // Keep the tiny rail and frame icons sharp when the user opens the detail.
 const scale=name==='lienzo'?2.5:name==='comparar'||name==='ahorro'?1.25:1.75
 const clip={x:0,y:0,...page.viewportSize(),scale}
 const {data}=await session.send('Page.captureScreenshot',{format:'webp',quality:86,fromSurface:true,clip})
 screens[name]=Buffer.from(data,'base64')
}
try{
 await page.goto(url)
 await btn('Probar prototipo').waitFor()
 await page.waitForFunction(()=>document.querySelector('iframe[data-prototype-id]')?.offsetWidth>0)
 await page.waitForTimeout(1150)

 await capture('lienzo',{
   write:btn(/Escribir a Codex/), comment:btn('Comentar elemento'), style:btn('Editar formato'),
   library:btn('Biblioteca de referencias'), play:btn('Probar prototipo'),
   actions:btn('Acciones del frame'), review:btn('Revisar y corregir')
 })

 await btn('Ajustes y color').click()
 await btn(/^Automatización/).click()
 await toggle('Ahorrar tokens').click()
 await capture('ahorro',{
   saving:[text('Ahorrar tokens'),toggle('Ahorrar tokens'),btn('Equilibrada')],
   direct:[text('Modo directo'),toggle('Modo directo')]
 })
 await btn('Cerrar ajustes').click()
 await page.locator('.rq-side-drawer').waitFor({state:'detached'})

 await w.request('api/references/from-prototype/'+frame.id,'POST',{title:frame.title})
 await page.reload()
 await btn('Biblioteca de referencias').click()
 await btn('Fijar').first().waitFor()
 await page.waitForFunction(()=>[...document.querySelectorAll('img')].every(el=>el.complete))
 await capture('biblioteca',{pin:btn('Fijar').first()})
 await keyboard.press('Escape')
 await page.locator('.rq-side-drawer').waitFor({state:'detached'})
 await keyboard.press('/')
 await btn('Auto').waitFor()
 await capture('pedido',{intent:btn('Auto')})
 await keyboard.press('Escape')

 await w.request('api/comments','POST',{body:'Haz más grande este título.',prototypeId:frame.id,x:25,y:35,anchorType:'artboard'})
 await page.reload()
 await page.locator('#rq-comments-toggle').click()
 await btn(/^Enviar lote/).waitFor()
 await page.waitForTimeout(1250)
 await capture('comentarios',{batch:btn(/^Enviar lote/)})

 const pair=await workspace('comparar')
 const first=await pair.save({title:'Versión clara',html,interactive:true})
 const dark=html.replace('#fbf8f1','#153936').replace('#1e3835','#faf4e8')
   .replace('background:#1e413c;color:white','background:#f9cdaa;color:#153936')
   .replace('padding-top:5%','padding-top:5%;flex-direction:row-reverse')
 const second=await pair.save({title:'Versión oscura',html:dark,interactive:true})
 await pair.s.updatePrototype(first.id,{x:0,y:0})
 await pair.s.updatePrototype(second.id,{x:1280,y:0})
 await page.goto(await recovery(pair,panel))
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===2)
 await page.waitForTimeout(1100)
 await btn('Centrar canvas').click()
 await page.waitForTimeout(850)
 await capture('comparar',{compare:[page.locator('.react-flow__node').first(),page.locator('.react-flow__node').last()]})
 await page.mouse.click(250,145,{button:'right'})
 if(!await btn('Ordenar frames').isEnabled())throw Error('No se puede ordenar el ejemplo con dos frames')
 await capture('nuevo',{arrange:btn('Ordenar frames')})

 // Persist the complete set only when every control was found.
 const lines=['/// <reference types="vite/client" />','// Generado con node tools/help-images.mjs tras compilar el panel.']
 for(const [name,bytes] of Object.entries(screens)){
   await writeFile(join(out,name+'.webp'),bytes)
   lines.push("import "+name+" from './"+name+".webp?inline';")
 }
 lines.push('', 'export const HELP_SCREEN = '+JSON.stringify(page.viewportSize())+';', 'export const HELP_TARGETS = {')
 for(const [key,[name,...box]] of Object.entries(spots))lines.push('  '+key+': ['+[name,...box].join(', ')+'],')
 lines.push('} as const;','')
 await writeFile(join(out,'screens.ts'),lines.join('\n'))
 console.log(Object.keys(screens).length+' capturas, '+Object.keys(spots).length+' ubicaciones.')
}finally{
 await page.context().close()
 await closeCaptureBrowser()
}
