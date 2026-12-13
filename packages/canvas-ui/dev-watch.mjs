import {watch} from 'node:fs'
import {createHash} from 'node:crypto'
import {build} from 'vite'

const hash=value=>createHash('sha256').update(value).digest('hex')
let busy=false, pending=false, timer
async function compile(){
  if(busy){pending=true;return}
  busy=true
  try{
    const result=await build({logLevel:'silent',build:{write:false}})
    const js=result.output.find(a=>a.fileName==='assets/app.js').code
    const css=String(result.output.find(a=>a.fileName==='assets/app.css').source)
      .replace(/@font-face\{[^}]*data:font\/woff2[^}]*\}/g,'')
    process.send({js,css,jsId:hash(js),cssId:hash(css)})
  }catch(error){process.send({error:String(error.message).slice(0,400)})}
  finally{busy=false;if(pending){pending=false;queue()}}
}
function queue(){clearTimeout(timer);timer=setTimeout(compile,140)}
process.on('disconnect',()=>process.exit(0))
watch('src',{recursive:true},queue)
compile()
