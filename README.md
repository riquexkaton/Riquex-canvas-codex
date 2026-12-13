# Riquex Canvas para Codex

Abre el complemento con «Abre Riquex Canvas». Los controles y el inspector se ejecutan en el panel MCP. Cada conversación tiene su propio directorio en ~/.riquex-canvas-codex/threads. Las referencias y las exportaciones se comparten en ~/.riquex-canvas-codex/references y exports. La prueba anterior se conserva en phase0 y no hace falta iniciar su servidor.

## Desarrollo local

Con Node 24 y pnpm 10, ejecutar en la raíz

    pnpm install --frozen-lockfile
    npm ci --prefix runtime --ignore-scripts
    pnpm build
    pnpm test
    node runtime/configure.mjs
    codex plugin marketplace add ./market
    codex plugin add riquex-canvas@riquex-local

El paquete se registra mediante el catálogo local market. Su .mcp.json apunta a runtime/main.mjs de este equipo. Si se mueve la carpeta hay que volver a ejecutar `node runtime/configure.mjs` y reinstalar el complemento. El servidor se inicia por stdio y solo abre una vista HTTP temporal en loopback para capturar un frame o revisar el DOM.

## Uso

- riquex_open abre el lienzo de este hilo.
- riquex_context devuelve el estado y, con id, el HTML editable.
- riquex_begin activa el indicador de creación o edición antes de generar el HTML.
- riquex_frame guarda un diseño completo. Para editar se conserva el id. commentIds resuelve solo los comentarios aplicados.
- riquex_reference actualiza la clasificación de una referencia.
- riquex_ui transporta las acciones internas del panel. La selección se guarda al cambiar y el lienzo consulta actualizaciones cada 2,2 segundos mientras esté visible.

Los prototipos usan HTML autocontenido con Tailwind, Lucide y Chart.js locales. El panel limita el acceso de los iframes al almacenamiento y a recursos externos. Usa imágenes integradas si el cliente bloquea una URL. La extracción web y las revisiones requieren un navegador compatible instalado. El botón de detener cancela la reserva local. Si Codex sigue generando, se detiene desde el chat.

