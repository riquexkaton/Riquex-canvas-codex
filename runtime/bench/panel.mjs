import {launchBrowser} from '../../packages/server/dist/browser/launch.js'

// Both builds use the same independent observation, including builds which
// predate the optional in-panel timing hook. Ignore the loader and old HTML.
export async function openPanel(url){
 const origin=new URL(url).origin
 if(!origin.startsWith('http://127.0.0.1:'))throw Error('Se requiere un panel aislado local')
 // Generation can exceed the shared capture browser's three-minute idle TTL.
 const browser=await launchBrowser()
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce',
   serviceWorkers:'block',acceptDownloads:false})
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
 await page.routeWebSocket('**/*',ws=>ws.close())
 page.on('dialog',d=>void d.dismiss())
 page.on('popup',p=>void p.close())
 await page.goto(url)
 await page.getByRole('button',{name:'Biblioteca de referencias'}).waitFor({timeout:12000})
 return {
   async observe(edit){
     if(edit)await page.waitForSelector('iframe[data-prototype-id][data-revealed="true"]',{timeout:9000})
     await page.evaluate(()=>{
       const before=new Set([...document.querySelectorAll('iframe')].map(f=>f.srcdoc))
       let previous
       const check=()=>{
         const el=document.querySelector('iframe[data-prototype-id][data-revealed="true"]')
         if(el&&document.visibilityState==='visible'&&el.checkVisibility({opacityProperty:true,visibilityProperty:true})){
           const r=el.getBoundingClientRect()
           if(r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&el.srcdoc&&!before.has(el.srcdoc)){
             if(previous===el){window.rqFirstPaint=Date.now();return}
             previous=el
           }
         }
         requestAnimationFrame(check)
       }
       requestAnimationFrame(check)
     })
   },
   async visible(){
     await page.waitForFunction(()=>window.rqFirstPaint,null,{timeout:4500}).catch(()=>{})
     return page.evaluate(()=>window.rqFirstPaint??null)
   },
   close:async()=>{await browser.close()}
 }
}
