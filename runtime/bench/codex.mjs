import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {usageCounter,weighted} from './usage.mjs'

// A benchmark client, never loaded by the extension. One empty ephemeral
// thread, no inherited tools, no shell, no filesystem or network tools.
export async function openSession({cwd,model,tools,instructions,onTool,onUsage}){
 const child=spawn('codex',['app-server'],{cwd,windowsHide:true,stdio:['pipe','pipe','pipe']})
 const waiting=new Map()
 const lines=createInterface({input:child.stdout})
 let sequence=0,threadId,counter,complete,fail,closed=false,interrupt=false
 function send(value){
   if(!closed)child.stdin.write(JSON.stringify(value)+'\n')
 }
 function call(method,params){
   return new Promise((resolve,reject)=>{
     const id=++sequence
     const alarm=setTimeout(()=>{
       waiting.delete(id)
       reject(Error('Tiempo agotado en '+method))
     },30000)
     waiting.set(id,r=>{
       clearTimeout(alarm)
       if(r.error)reject(Error(method+': '+r.error.message?.slice(0,240)))
       else resolve(r.result)
     })
     send({id,method,params})
   })
 }
 function close(){
   if(closed)return
   closed=true
   lines.close()
   for(const notify of waiting.values())notify({error:{message:'Codex desconectado'}})
   waiting.clear()
   child.stdin.end()
   child.stdout.destroy()
   child.stderr.destroy()
   child.kill()
 }
 function stop(error){
   fail?.(error)
   close()
 }
 child.stderr.resume()
 child.once('error',stop)
 child.stdin.on('error',stop)
 child.once('exit',()=>stop(Error('Terminó el servidor de Codex')))
 lines.on('line',line=>{
   let r
   try{r=JSON.parse(line)}catch{return stop(Error('Respuesta de Codex inválida'))}
   const p=r.params
   if(!r.method){
     waiting.get(r.id)?.(r)
     waiting.delete(r.id)
     return
   }
   if(r.id!=null){
     if(!threadId||p?.threadId!==threadId||r.method!=='item/tool/call'||!tools.some(t=>t.name===p.tool)){
       send({id:r.id,error:{code:-32601,message:'No disponible en el ensayo'}})
       return
     }
     Promise.resolve().then(()=>onTool(p.tool,p.arguments)).then(result=>send({id:r.id,result}),stop)
     return
   }
   if(!threadId||p?.threadId!==threadId)return
   try{
     if(r.method==='thread/tokenUsage/updated'&&counter.update(p))onUsage?.(counter.report())
     if(r.method==='turn/completed')complete({status:interrupt?'budget':p.turn.status,
       error:p.turn.error?.message?.slice(0,160),usage:counter.report()})
   }catch(error){stop(error)}
 })
 try{
   await call('initialize',{clientInfo:{name:'riquex_frames',version:'1.0.0'},capabilities:{experimentalApi:true}})
   send({method:'initialized'})
   const {thread,model:actual}=await call('thread/start',{
     ephemeral:true,isolatedDynamicTools:true,dynamicTools:tools,environments:[],selectedCapabilityRoots:[],
     model,allowProviderModelFallback:false,baseInstructions:'Crea prototipos web con Riquex Canvas. Trabaja solo en el frame reservado para este encargo.',
     developerInstructions:instructions
   })
   if(actual!==model)throw Error('El modelo solicitado no está disponible')
   threadId=thread.id
   counter=usageCounter(threadId)
   return {
     close,
     usage:()=>counter.report(),
     async generate({prompt,effort,rates,limit,timeoutMs}){
       if(complete||!Number.isFinite(limit)||limit<=0||!Number.isFinite(timeoutMs)||timeoutMs<=0)
         throw Error('Presupuesto inválido o sesión ya utilizada')
       const done=new Promise((ok,bad)=>{complete=ok;fail=bad})
       const deadline=Date.now()+timeoutMs
       let active
       const timer=setInterval(()=>{
         const usage=counter.report()
         if(!interrupt&&active&&(Date.now()>=deadline||usage&&weighted(usage,rates)>=limit)){
           interrupt=true
           call('turn/interrupt',{threadId,turnId:active}).catch(stop)
         }
         if(Date.now()>deadline+15000)stop(Error('Tiempo agotado en la generación'))
       },150)
       try{
         call('turn/start',{threadId,effort,input:[{type:'text',text:prompt}]}).then(({turn})=>{active=turn.id},stop)
         return await done
       }finally{clearInterval(timer)}
     }
   }
 }catch(error){close();throw error}
}
