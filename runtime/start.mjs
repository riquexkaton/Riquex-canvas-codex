import {spawn} from 'node:child_process'
import {serverCommand} from './server-command.mjs'

// For local stdio only. Codex starts the selected executable directly.
const {command,args,env}=serverCommand(process.argv[2]?.replace(/^--/,''))
if(args.length){
  await import('./main.mjs')
}else{
  const child=spawn(command,args,{stdio:'inherit',env:{...process.env,...env}})
  child.on('exit',code=>{process.exitCode=code??1})
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal))
}
