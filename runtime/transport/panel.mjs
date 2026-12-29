// Both transports must agree on which requests own their own queue boundaries.
export function dispatchPanel(w,path,method='GET',body={}){
 if(!['GET','POST','PATCH','DELETE'].includes(method)||typeof path!=='string'||
   !path.startsWith('api/')&&!path.startsWith('preview/'))throw Error('Solicitud inválida')
 const request=()=>w.request(path,method,body)
 if(method==='GET'&&/^api\/prototypes\/[^/]+\/thumbnail$/.test(path))return request()
 if(/^api\/prototypes\/[^/]+\/visual-review(?:\/|$)/.test(path)){
   if(method!=='POST'||!/^api\/prototypes\/[^/]+\/visual-review$/.test(path))throw Error('Solicitud inválida')
   return request()
 }
 return w.run(request)
}
