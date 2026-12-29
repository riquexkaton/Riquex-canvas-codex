import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {ReferenceLibraryRegistry} from './adapters/references.mjs'
import {extractUrlSections} from '../packages/server/dist/urlExtractor.js'
import {ExtractUrlInputSchema,SaveReferenceInputSchema,SaveFullPageReferenceInputSchema} from './adapters/shared.mjs'

test('extracción de escritorio y móvil, guardado de una sola sección y selección del catálogo',async t=>{
  const root=await mkdtemp(join(tmpdir(),'rq-library-'))
  const library=new ReferenceLibraryRegistry(root)
  const page='<!doctype html><html lang="es"><title>Estudio local</title>'+
    '<style>body{font:18px system-ui;margin:0}section{min-height:420px;padding:40px}#dos{background:#254026;color:white}</style>'+
    '<main><section id="uno"><h1>Agenda del mes</h1><p>Elige un día para conocer las actividades.</p></section>'+
    '<section id="dos"><h2>Horarios</h2><p>Visitas de lunes a viernes en horario de mañana.</p></section></main></html>'
  const server=createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(page))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/'
  const input=ExtractUrlInputSchema.parse({url,includeMobile:true,waitMs:0,selector:'section'})
  await assert.rejects(library.extractFromUrl(input),/locales o privadas/)
  const result=await extractUrlSections(input,library.stagingDir,{allowLocalhost:true})
  assert.equal(result.pageTitle,'Estudio local')
  assert.equal(result.sections.length,2)
  const chosen=result.sections[1]
  assert.equal(chosen.headingText,'Horarios')
  const fields={extractionId:result.extractionId,sectionId:chosen.sectionId,title:'Agenda de visitas',category:'hero',
    layoutAnatomy:'Título y horario de una sola columna',whyItWorks:['Horario destacado']}
  await assert.rejects(library.saveFromExtraction(SaveReferenceInputSchema.parse({...fields,sectionId:'otra'})))
  const entry=await library.saveFromExtraction(SaveReferenceInputSchema.parse(fields))
  assert.equal(entry.sourceUrl,url)
  for(const key of ['desktopImagePath','mobileImagePath']){
    assert.ok(entry[key]&&chosen[key],key)
    assert.deepEqual(await readFile(entry[key]),await readFile(chosen[key]))
    assert.notDeepEqual(await readFile(entry[key]),await readFile(result.sections[0][key]))
  }
  const reopened=new ReferenceLibraryRegistry(root)
  assert.deepEqual((await reopened.listReferences()).map(e=>e.id),[entry.id])
  const full=await reopened.saveFullPageFromExtraction(SaveFullPageReferenceInputSchema.parse({
    extractionId:result.extractionId,title:'Calendario',sectionIds:[chosen.sectionId]
  }))
  assert.equal(full.sectionImagePaths.length,1)
  const pinned=await reopened.matchForPrompt({prompt:'agenda',pinnedReferenceIds:[entry.id],onlyPinned:true})
  assert.deepEqual(pinned.map(e=>e.id),[entry.id])
})
