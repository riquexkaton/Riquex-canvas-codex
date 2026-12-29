import { useEffect, useRef, useState } from "react";
import { request } from "../../lib/api";
import { documents } from "../../lib/previewQueue";

export function usePreview(id:string|undefined, token:number, freeze:boolean, miniature=false) {
  return usePreviewDocument(id,token,{freeze,miniature})?.html
}

type PreviewDocument = {
  id: string
  token: number
  navigation: number
  html: string
  kind: 'loader' | 'design' | 'error'
}

// Resolve theme colors in the shell because a sandboxed srcdoc cannot inherit them.
function previewErrorHtml() {
  const probe = document.createElement("span")
  document.body.append(probe)
  const tone = (token: string) => {
    probe.style.color = "var(--cs-" + token + ")"
    return getComputedStyle(probe).color
  }
  const background = tone("shell")
  const text = tone("ink")
  probe.remove()
  return `<!doctype html><html lang="es"><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:${background};color:${text};font:14px/1.5 system-ui;text-align:center"><p role="alert">No se pudo cargar el frame.<br>Vuelve a cargar la vista desde el menú del frame.</p></body></html>`
}

export function usePreviewDocument(
  id: string | undefined, token: number,
  {freeze, miniature=false, artboard=false, priority=0}: {freeze: boolean; miniature?: boolean; artboard?: boolean; priority?: number}
) {
  const [doc,setDoc]=useState<PreviewDocument>()
  const queued = useRef<ReturnType<typeof documents.schedule> | null>(null)
  useEffect(()=>{
    let live = true
    if (!id) { setDoc(undefined); return }
    // Priority affects scheduling only. Selecting an already loaded board
    // must not fetch the document again or restart its navigation.
    const ticket = documents.schedule({ priority, run: async () => {
      try {
        let { raw } = await request(`preview/${id}`, 'GET', { freeze, artboard })
        if (typeof raw !== 'string') throw Error('Vista previa no disponible')
        if (!live) return
        const kind = raw.includes('data-rq-loader="true"') ? 'loader' : 'design'
        // Miniatures must not send selection or geometry events to the editor.
        if (miniature) raw = raw.replace('<script src="../../__bridge/inspector-bridge.js"></script>', "")
        const html = raw.replace(/<script src="\.\.\/\.\.\/(?:kit|__bridge)\/([^"]+)"><\/script>/g,
          (_: string, key: string) => '<script>' + window.rqScripts[key].replace(/<\/script/gi, '<\\/script') + '</script>')
        // Publishing an unchanged draft should not restart its iframe or lose its paint signal.
        setDoc(prev => ({ id, html, token, kind,
          navigation: prev?.id === id && prev.html === html ? prev.navigation : token }))
      } catch {
        if (live) setDoc({ id, token, navigation: token, kind: 'error', html: previewErrorHtml() })
      }
    } })
    queued.current = ticket
    return () => { live = false; ticket.cancel(); queued.current = null }
  },[id,token,freeze,miniature,artboard])
  useEffect(() => { queued.current?.prioritize(priority) }, [priority])
  return doc?.id===id ? doc : undefined
}
