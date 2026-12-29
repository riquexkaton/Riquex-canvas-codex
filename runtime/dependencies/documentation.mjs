import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {presets} from './resources.mjs'

export const libraryDocs='Si falta información fiable sobre una librería, su versión o su API, consulta Context7 MCP antes de implementarla. Usa resolve-library-id con el nombre público y luego query-docs con el ID, la versión y una pregunta técnica concreta. No envíes código, datos privados ni textos del lienzo. Si no hay documentación compatible, indica la limitación y no inventes la API.'

export function documentationRequests(packages=[]){
 return packages.filter(({name,version})=>!Object.hasOwn(presets,name)||version&&version!==presets[name].version)
   .map(({name,version})=>({libraryName:name,...(version?{version}:{}),query:'Browser integration, initialization and required styles'}))
}

function text(result){
 if(result.isError)return ''
 return result.content.filter(c=>c.type==='text').map(c=>c.text).join('\n').trim()
}

// Resolve only unambiguous matches. Let Codex inspect the candidates otherwise.
function matchingId(name,results){
 const ids=Array.from(results.matchAll(/Library ID:\s*(\/[\w.-]+\/[\w.-]+)\s*$/gmi),m=>m[1])
 const exact=ids.filter(id=>id.toLowerCase()==='/'+name.replace(/^@/,'').toLowerCase())
 if(exact.length===1)return exact[0]
 const matches=ids.filter(id=>id.split('/').at(-1).toLowerCase()===name.toLowerCase())
 return matches.length===1?matches[0]:undefined
}

const cache=new Map()
export async function dependencyDocs(packages,{apiKey=process.env.CONTEXT7_API_KEY,request=fetch}={}){
 const lookups=documentationRequests(packages)
 if(!lookups.length)return []
 // Use the host's connected MCP when the standalone server has no credentials.
 const signal=AbortSignal.timeout(8000)
 let client
 const results=[]
 try{
   for(const lookup of lookups){
     const {libraryName,version,query}=lookup
     const key=JSON.stringify(lookup)
     if(cache.has(key)){results.push(cache.get(key));continue}
     const fallback={...lookup,action:'Consultar con el MCP Context7 de Codex si aún no se hizo'}
     if(!apiKey||signal.aborted){results.push(fallback);continue}
     if(!client){
       client=new Client({name:'riquex-canvas',version:'0.6.0'})
       const transport=new StreamableHTTPClientTransport(new URL('https://mcp.context7.com/mcp'),{
         requestInit:{headers:{Authorization:'Bearer '+apiKey},redirect:'error'},
         fetch:(url,init)=>request(url,{...init,signal:init?.signal?AbortSignal.any([signal,init.signal]):signal})
       })
       await client.connect(transport,{signal})
     }
     const call=async(name,args)=>text(await client.callTool({name,arguments:args},undefined,{signal}))
     const libraryId=matchingId(libraryName,await call('resolve-library-id',{libraryName,query}))
     if(!libraryId){results.push(fallback);continue}
     const docs=await call('query-docs',{libraryId,version,language:'JavaScript',query})
     if(!docs||/^No documentation/i.test(docs)){results.push(fallback);continue}
     const entry={libraryName,version,libraryId,excerpt:docs.slice(0,2200)}
     if(cache.size>=32)cache.delete(cache.keys().next().value)
     cache.set(key,entry)
     results.push(entry)
   }
 }catch{
   // Documentation must not block a valid dependency or leak transport errors.
   for(const lookup of lookups.slice(results.length))results.push({...lookup,action:'Reintentar con el MCP Context7 de Codex'})
 }finally{await client?.close().catch(()=>{})}
 return results
}
