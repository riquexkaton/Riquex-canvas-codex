import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
const read=f=>readFileSync(f,'utf8')
const ui='packages/canvas-ui/dist/'
const assets={}
for(const file of ['tailwind-browser.js','lucide.min.js','chart.umd.min.js','inspector-bridge.js']){
 assets[file]=read('packages/'+(file.startsWith('inspector')?'bridge':'prototype-kit')+'/dist/'+file)
}
const client=await build({entryPoints:['runtime/client.js'],nodePaths:['runtime/node_modules'],bundle:true,minify:true,write:false})
const script=js=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>'
const logo='data:image/svg+xml;base64,'+readFileSync('market/plugins/riquex-canvas/assets/logo.svg').toString('base64')
// Register bundled WOFF2 bytes before React measures the toolbar.
function installFonts(faces) {
  const root = document.documentElement
  root.dataset.rqFonts = 'loading'
  // Sandboxed previews have independent FontFaceSets. Share packaged faces on demand.
  window.addEventListener('message', event => {
    if(event.data?.type !== 'rq:request-font') return
    const frame=Array.from(document.querySelectorAll('iframe[data-prototype-id],iframe[data-player-prototype-id]'))
      .find(el=>el.contentWindow===event.source)
    if(!frame)return
    const family=event.data.family
    const selected=faces.filter(face=>face.family===family)
    if(selected.length)frame.contentWindow.postMessage({type:'rq:font',family,faces:selected},'*')
  })
  window.rqFontReady = Promise.allSettled(faces.map(async ({ family, source, descriptors }) => {
    const bytes = Uint8Array.from(atob(source), c => c.charCodeAt(0))
    const face = new FontFace(family, bytes, descriptors)
    document.fonts.add(await face.load())
    return face
  })).then(results => {
    root.dataset.rqFonts = results.every(r => r.status === 'fulfilled') ? 'ready' : 'fallback'
    for (const r of results) if (r.status === 'rejected') console.warn('Riquex font',r.reason)
  })
}
const faces=[]
const styles=read(ui+'assets/app.css').replace(/@font-face\{([^}]+)\}/g,(rule,body)=>{
  const source=body.match(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/)?.[1]
  if(!source)return rule
  const property=name=>body.match(new RegExp('(?:^|;)'+name+':([^;]+)'))?.[1]
  const descriptors={weight:property('font-weight'),style:property('font-style'),stretch:property('font-stretch'),unicodeRange:property('unicode-range')}
  faces.push({family:property('font-family').replace(/["']/g,''),descriptors,source})
  return ''
})
if(faces.length!==6)throw Error('Faltan fuentes de Riquex')
const fontScript='<script id="rq-fonts">('+installFonts.toString()+')('+JSON.stringify(faces)+')</script>'
const base=read(ui+'index.html').replace('</head>','<link rel="icon" href="'+logo+'"></head>').replace(/<script[^>]*src="[^"]*app.js[^"]*"><\/script>/,'')
 .replace(/<link[^>]*href="[^"]*app.css[^"]*"[^>]*>/,()=>'<style id="rq-ui">'+styles+'</style>'+fontScript)
const hash=value=>createHash('sha256').update(value).digest('hex')
const ids={jsId:hash(read(ui+'assets/app.js')),cssId:hash(styles)}
const page=base.replace('</body>',()=>script('window.rqVersion='+JSON.stringify(ids)+';window.rqScripts='+JSON.stringify(assets))+'<riquex-client hidden></riquex-client>'+script(client.outputFiles[0].text)+'<!--rq-end-->'+script('window.rqFontReady.then(()=>{'+read(ui+'assets/app.js')+'\n})')+'</body>')
writeFileSync('runtime/canvas.html',page)
console.log('Riquex Canvas MCP',page.length)




