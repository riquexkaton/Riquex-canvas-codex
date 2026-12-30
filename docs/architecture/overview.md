# Riquex Canvas para quien va a cambiar código

Ejecuta `pnpm run map` y después `pnpm run map acciones`. Abre la primera prueba y los puntos de entrada del síntoma. Para automatizar la búsqueda usa `node tools/architecture.mjs acciones --json`. Las líneas se calculan al consultar el [mapa](tasks.json). Excluye `dist`, `node_modules`, `runtime/canvas.html`, HTML privados y capturas del contexto inicial.

## Recorrido de una edición

1. [El servidor MCP](../../runtime/main.mjs) ensambla un [espacio por conversación](../../runtime/core.mjs). El panel y la recuperación local comparten [la cola de solicitudes](../../runtime/transport/panel.mjs) y [las rutas](../../runtime/transport/routes.mjs). Las referencias, recursos y apariencia son compartidos.
2. En [el panel](../../packages/canvas-ui/src/features/), Zustand gobierna la selección y zundo conserva el historial de prototipos. El servidor persiste el estado. Cada lector confirma su propia revisión. Si el catálogo de referencias cambió durante una lectura, se vuelve a pedir completo.
3. `riquex_context` admite resumen y búsqueda. `riquex_frame` [prepara el borrador](../../runtime/review/submit.mjs) con su versión, requisitos y parches. [La inspección](../../runtime/verification/inspect.mjs) combina capturas y sondas funcionales. Un candidato de reparación requiere otra medición.
4. `riquex_review` valida ticket, pase y presupuesto. Se reserva dentro de la cola, se mide fuera y se comprueban de nuevo el espacio, el reinicio y la versión antes de [decidir](../../runtime/review/decision.mjs) y [publicar](../../runtime/review/publish.mjs). La publicación resuelve solo los comentarios indicados.
5. [El formato local](../../runtime/frames/save-format.mjs) compara el HTML original. Ambos flujos comparten [la escritura protegida](../../runtime/frames/save.mjs). Un conflicto conserva el borrador del editor. El inspector se comunica con su propio iframe. Una miniatura se puede compartir por contenido.

## Límites

El [modo directo](../../runtime/frames/prepare-request.mjs) se elige por conversación y se conserva al reservar el frame. Auto puede responder sin crear nada. Para guardar directamente, `riquex_frame` acepta el [identificador de un solo uso](../../runtime/frames/auto-request.mjs) que valida de nuevo dentro de la cola de publicación. Una edición exige la versión vigente. El resultado tiene `quality: "off"` y no se acredita como revisión superada.

En ahorro, las ediciones adaptables con parches y revisión equilibrada usan las dos capturas del primer pase en una respuesta. Las [mediciones de contraste sobre ilustraciones](../../packages/server/src/browser/audit/overlay.ts) usan un recorte temporal local sin texto. La mediana de contraste es una alerta para revisar etiquetas sobre imágenes posicionadas, no una certificación de accesibilidad. Una medición interrumpida deja la cobertura incompleta.

Las hojas de [shared](../../packages/shared/src/) definen los contratos. Su índice público conserva las exportaciones. El runtime accede a módulos compilados mediante [adaptadores](../../runtime/adapters/). Las decisiones puras desconocen disco, navegador, SDK y estado de React. Las funciones de `page.evaluate` reciben sus datos de forma explícita. Las fachadas de revisión y reparaciones mantienen los ensayos publicados.

- Si «Limpiar filtros» cambia solo una etiqueta, mide los mismos campos antes y después del clic. Conserva el código de hallazgo aunque cambie el idioma.
- Si se sustituye una tipografía, comprueba los glifos en Player y en la exportación. El éxito al cargar CSS por sí solo no demuestra qué familia dibujó las letras.

## Verificación

Tras [instalar las dependencias](../../README.md#desarrollo-local), ejecuta `pnpm run build` en Windows. El orden es shared, bridge, prototype-kit, panel, servidor, empaquetado, tipos y AOT. Para iterar en Node basta `pnpm run build:node`. Usa `pnpm run check:arch` y `pnpm run test:arch` para validar el mapa y los límites. `pnpm test` ejecuta las [suites](suites.json).

`pnpm run audit:node` y `pnpm run audit:aot` comparan los casos con [dos matrices](../../runtime/baselines/) del commit `3bbd6a9`. Solo las propuestas miden autocorrección. El segundo modo aplica soluciones conocidas. Para comprobar la lectura y escritura entre versiones usa `node runtime/bench/compatibility.mjs --binary RUTA_AL_EJECUTABLE_ANTERIOR`.

Guarda métricas, capturas, registros e informes fuera del repositorio. En Windows usa `%LOCALAPPDATA%\Riquex\benchmarks`. El servidor de pruebas debe tener su propio `RIQUEX_CODEX_DATA`. Conserva en Git los programas de prueba y los datos sintéticos de control.

- `node runtime/canvas-perf.mjs --complex 20 50 100` mide el panel. Para las miniaturas compara las mismas combinaciones en frío y en caliente con `runtime/bench/overview.mjs`. Algunas fases se solapan.
- `pnpm run bench:reading --verify-base` compara el volumen de código con el [mapa original](reading-3bbd6a9.json). Para medir la lectura por modelos usa `pnpm run bench:trials ruta/al/registro.json` con ambas revisiones, la misma configuración y al menos cuatro variantes inéditas. Separa localización y primer parche en sesiones independientes. Sigue el [formato validado](../../tools/architecture/trials.mjs) e incluye los intentos fallidos.

### Medir un encargo real

Usa `pnpm run bench:frames --brief RUTA.json` para validar la conexión sin generar. Requiere una sesión de Codex con App Server, hilos efímeros y herramientas dinámicas aisladas. Solo `--live` inicia un turno que consume cuota. Añade `--checkout RUTA` para probar otra copia ya compilada o `--save-tokens` para activar el ahorro. El servidor y el panel usan un directorio temporal propio por ejecución. Elige un destino privado con `--output RUTA` fuera del repositorio.

El JSON privado requiere `prompt`, `model`, `effort`, `timeoutMs`, `rates` con los pesos por millón de tokens `input`, `cached` y `output`, y `limit` en las mismas unidades. Para editar indica `seed` con la ruta al HTML y sus `requirements`. Usa material autorizado para el modelo. El piloto controla las herramientas disponibles y usa recursos locales. El banco avisa al alcanzar el 80 % del presupuesto. El umbral solicita una interrupción al recibir el contador, por lo que una respuesta ya en curso puede excederlo. El anfitrión puede no exponer tokens. En ese caso queda un valor nulo.

La instrumentación del servidor se activa con `RIQUEX_FRAME_METRICS=1`. Las marcas se conservan en memoria por reserva y pase. La primera vista observada desde fuera del panel se registra por separado. Los intervalos de herramientas simultáneas se cuentan una sola vez. El resto del turno incluye transporte, espera y generación. El banco registra tamaños, cantidad de fragmentos, capturas y contadores acumulados en `usageSamples`. Usa el total final de cada turno. Sumar las muestras duplicaría el historial. Para comprobar el ahorro local al editar con dos fuentes externas y Anime.js, usa `node runtime/benchmark.mjs --fonts --save-tokens` con una caché de prueba ya preparada o añade `--download`.

Alterna el orden de las versiones, conservando encargo, documento de partida, modelo, esfuerzo, presupuesto y revisión. Examina las capturas y comprueba las interacciones en el HTML resultante. `pnpm run bench:compare PARES.json` recibe una lista de parejas. Cada una contiene un `id` único y dos entradas `control` y `saving`, cada una con `file` relativo al registro de métricas y dos veredictos independientes, `visual` y `functional`. Incluye intentos fallidos. Los tiempos se comparan solo entre parejas observadas. El percentil 90 se informa desde 30 pares. Los registros, las capturas y los prototipos se conservan localmente bajo el directorio elegido.
