import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'

// Sample private bytes for only the Chromium instances started by this benchmark.
// All panels in the round share one peak. Never include other open browsers.
export async function memoryMonitor(browsers){
  if(process.platform!=='win32')return {start(){},stop(){},close(){}}
  const sessions=await Promise.all(browsers.map(browser=>browser.newBrowserCDPSession()))
  const collect=String.raw`while ($null -ne ($line = [Console]::ReadLine())) {
    [long] $bytes = 0
    foreach ($processId in $line.Split(',')) {
      try {
        $p = [Diagnostics.Process]::GetProcessById([int] $processId)
        $bytes += $p.PrivateMemorySize64
        $p.Dispose()
      } catch {}
    }
    [Console]::WriteLine($bytes)
  }`
  const reader=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',collect],
    {windowsHide:true,stdio:['pipe','pipe','inherit']})
  const output=createInterface({input:reader.stdout})
  let timer,reading,peak
  async function sample(){
    const details=await Promise.all(sessions.map(s=>s.send('SystemInfo.getProcessInfo')))
    const ids=details.flatMap(d=>d.processInfo.map(p=>p.id)).filter(id=>Number.isInteger(id)&&id>0)
    if(!ids.length||reader.exitCode!==null)return
    const value=once(output,'line',{signal:AbortSignal.timeout(2500)})
    reader.stdin.write([...new Set(ids)].join(',')+'\n')
    peak=Math.max(peak,Number((await value)[0]))
  }
  return {
    async start(){
      peak=0
      await sample()
      timer=setInterval(()=>{
        if(!reading)reading=sample().catch(()=>{}).finally(()=>{reading=undefined})
      },200)
    },
    async stop(){
      clearInterval(timer)
      await reading
      return peak?Math.round(peak/1048576):undefined
    },
    async close(){
      clearInterval(timer)
      reader.stdin.end()
      output.close()
      await Promise.all(sessions.map(s=>s.detach().catch(()=>{})))
    }
  }
}
