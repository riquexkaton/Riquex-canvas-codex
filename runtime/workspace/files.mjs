import {readFile,rename,writeFile} from 'node:fs/promises'
import {createHash,randomUUID} from 'node:crypto'

export const hash=s=>createHash('sha256').update(s).digest('hex')
export function valid(id){
 if(typeof id!=='string'||!/^[a-z0-9_-]+$/i.test(id))throw Error('Identificador inválido')
 return id
}
export const json=async path=>JSON.parse(await readFile(path,'utf8').catch(()=>'{}'))
export async function replaceFile(file,contents){
 const tmp=file+'.'+randomUUID()+'.tmp'
 await writeFile(tmp,contents)
 await rename(tmp,file)
}
