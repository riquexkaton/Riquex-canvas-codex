# Riquex Canvas para quien va a cambiar código

Ejecuta `pnpm run map` y después `pnpm run map acciones`. Abre la primera prueba y los puntos de entrada del síntoma. Para automatizar la búsqueda usa `node tools/architecture.mjs acciones --json`. Las líneas se calculan al consultar el [mapa](tasks.json). Excluye `dist`, `node_modules`, `runtime/canvas.html`, HTML privados y capturas del contexto inicial.

## Recorrido de una edición

1. [El servidor MCP](../../runtime/main.mjs) ensambla un [espacio por conversación](../../runtime/core.mjs). El panel y la recuperación local comparten [la cola de solicitudes](../../runtime/transport/panel.mjs) y [las rutas](../../runtime/transport/routes.mjs). Las referencias, recursos y apariencia son compartidos.
2. En [el panel](../../packages/canvas-ui/src/features/), Zustand gobierna la selección y zundo conserva el historial de prototipos. El servidor persiste el estado. Cada lector confirma su propia revisión. Si el catálogo de referencias cambió durante una lectura, se vuelve a pedir completo.
3. `riquex_context` admite resumen y búsqueda. `riquex_frame` [prepara el borrador](../../runtime/review/submit.mjs) con su versión, requisitos y parches. [La inspección](../../runtime/verification/inspect.mjs) combina capturas y sondas funcionales. Un candidato de reparación requiere otra medición.
4. `riquex_review` valida ticket, pase y presupuesto. Se reserva dentro de la cola, se mide fuera y se comprueban de nuevo el espacio, el reinicio y la versión antes de [decidir](../../runtime/review/decision.mjs) y [publicar](../../runtime/review/publish.mjs). La publicación resuelve solo los comentarios indicados.
5. [El formato local](../../runtime/frames/save-format.mjs) compara el HTML original. Ambos flujos comparten [la escritura protegida](../../runtime/frames/save.mjs). Un conflicto conserva el borrador del editor. El inspector se comunica con su propio iframe. Una miniatura se puede compartir por contenido.

## Límites

Las hojas de [shared](../../packages/shared/src/) definen los contratos. Su índice público conserva las exportaciones. El runtime accede a módulos compilados mediante [adaptadores](../../runtime/adapters/). Las decisiones puras desconocen disco, navegador, SDK y estado de React. Las funciones de `page.evaluate` reciben sus datos de forma explícita. Las fachadas de revisión y reparaciones mantienen los ensayos publicados.

- Si «Limpiar filtros» cambia solo una etiqueta, mide los mismos campos antes y después del clic. Conserva el código de hallazgo aunque cambie el idioma.
- Si se sustituye una tipografía, comprueba los glifos en Player y en la exportación. El éxito al cargar CSS por sí solo no demuestra qué familia dibujó las letras.

## Verificación

Tras [instalar las dependencias](../../README.md#desarrollo-local), ejecuta `pnpm run build` en Windows. El orden es shared, bridge, prototype-kit, panel, servidor, empaquetado, tipos y AOT. Para iterar en Node basta `pnpm run build:node`. Usa `pnpm run check:arch` y `pnpm run test:arch` para validar el mapa y los límites. `pnpm test` ejecuta las [suites](suites.json).

`pnpm run audit:node` y `pnpm run audit:aot` comparan los casos con [dos matrices](../../runtime/baselines/) del commit `3bbd6a9`. Solo las propuestas miden autocorrección. El segundo modo aplica soluciones conocidas. Consulta [resultados y reproducción](results.md) y [cómo evaluar la lectura](evaluation.md).
