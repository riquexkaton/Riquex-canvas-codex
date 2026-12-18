# Riquex Canvas para Codex

Abre el complemento con «Abre Riquex Canvas». Los controles y el inspector se ejecutan en el panel MCP. Cada conversación tiene su propio directorio en ~/.riquex-canvas-codex/threads. Las referencias y las exportaciones se comparten en ~/.riquex-canvas-codex/references y exports. La prueba anterior se conserva en phase0 y no hace falta iniciar su servidor.

## Desarrollo local

Con Node 24 y pnpm 10, ejecutar en la raíz. El proyecto instala Bun 1.5.0 localmente. No hace falta cambiar el Bun global.

    pnpm install --frozen-lockfile
    npm ci --prefix runtime --ignore-scripts
    pnpm build
    pnpm test
    node runtime/configure.mjs
    codex plugin marketplace add ./market
    codex plugin add riquex-canvas@riquex-local

El paquete se registra mediante el catálogo local market. El archivo `.mcp.json` generado contiene rutas absolutas de este equipo. Si mueves la carpeta, cambia la ruta de Node o quieres cambiar de motor, vuelve a configurar y registrar el complemento. El servidor se inicia por stdio y solo abre una vista HTTP temporal en loopback para capturar un frame o revisar el DOM.

### Servidor híbrido y comprobación de tipos

`pnpm build` genera la versión Node, comprueba los cuatro proyectos TypeScript con Bun Check y compila el servidor con Bun AOT. El ejecutable queda en `runtime/dist/riquex-canvas` (con extensión `.exe` en Windows). Incluye el panel HTML, el logotipo, el puente, las fuentes y el kit de prototipos. Se verifica el panel antes de sustituir el binario anterior. La compilación AOT es experimental y se realiza en el sistema y arquitectura de destino.

- `pnpm check` repite la comprobación rápida sin emitir archivos. Después de cambiar la API de `shared`, actualiza sus declaraciones con `pnpm --filter @riquex/shared build`. La compilación completa ya lo hace.
- `pnpm start` elige AOT si el ejecutable arranca y el panel integrado está actualizado. Si falla la comprobación, usa Node. `pnpm start:node` fuerza Node. Estos comandos son para pruebas locales.
- `node runtime/configure.mjs` hace la misma selección al configurar Codex. Acepta `--aot` para exigir un ejecutable válido y `--node` para usar Node directamente. Codex inicia el motor elegido sin un proceso intermediario. La selección queda fija hasta reconfigurar el complemento.
- `pnpm test:runtime` prueba la integración con Codex, la recuperación y el modo desarrollador. Si existe el binario se prueban ambos motores. `pnpm test` incluye además la suite completa. Las pruebas usan directorios de datos temporales.

Para recuperar el funcionamiento con Node aunque Bun o el ejecutable fallen, ejecuta en la raíz y reinicia el complemento en Codex.

    pnpm run build:node
    node runtime/configure.mjs --node
    codex plugin add riquex-canvas@riquex-local

Para volver a AOT usa `pnpm build`, `node runtime/configure.mjs --aot` y el mismo comando de instalación. Ambos motores conservan las mismas conversaciones y recursos. El campo `runtime` de `riquex_recovery` indica el motor en ejecución. Si `buildChanged` es verdadero, vuelve a compilar y reinicia el complemento para cargar el panel nuevo.

## Uso

Los comentarios y respuestas se guardan por defecto en el lote de la conversación. Abre **Comentarios** para editar o eliminar pendientes, usa el avión de papel para enviar uno o pulsa **Enviar lote** para enviarlos juntos. Los enviados pasan a **En proceso** y salen del lote. Si Codex rechaza el envío, vuelven a quedar pendientes. Las notas libres del lienzo se quedan en el panel.

Para enviar automáticamente los comentarios y respuestas nuevos, activa **Ajustes → Automatización → Enviar comentarios al instante**. El cambio se aplica al chat actual y conserva el lote pendiente. Al actualizar desde una versión anterior, el envío inmediato queda desactivado hasta que lo actives en cada chat.

Para eliminar varios frames, activa **Navegar y mover** y usa Ctrl o Cmd + clic, o mantén Mayús y arrastra desde el fondo del lienzo. Ctrl o Cmd + A selecciona todos los frames de la conversación. Pulsa Supr o Retroceso, o abre el menú contextual de la selección y elige **Eliminar**. En **Ajustes → Frames y Sesión** también puedes filtrar y marcar los resultados. Una sola confirmación elimina los frames y sus comentarios.

En **Ajustes → Restablecer**, elige **Restablecer Riquex Canvas** y confirma con **Borrar todo** para volver a los ajustes de fábrica. Se borran los frames, comentarios y capturas de todas las conversaciones, las preferencias, el fondo, la biblioteca de referencias, la caché y las exportaciones generadas en la carpeta de Riquex. Antes de confirmar, copia fuera de esa carpeta los archivos que quieras conservar. El restablecimiento es irreversible y conserva los chats y ajustes de Codex.

- riquex_open abre el lienzo de este hilo.
- riquex_context devuelve la selección y el catálogo local. Con id incluye HTML y baseVersion. Usa match para un fragmento literal, scope=summary para omitir el documento, scope=all para el contexto amplio y styleFrom para reutilizar estilos de una pantalla relacionada.
- riquex_begin activa el indicador de creación o edición antes de generar el HTML.
- riquex_frame acepta html completo o patches con id y baseVersion. Los pares before/after deben identificar fragmentos únicos que no se solapen en la misma versión. Para editar se conserva el id. commentIds resuelve solo los comentarios aplicados de ese frame.
- riquex_reference actualiza la clasificación de una referencia.
- riquex_ui transporta las acciones internas del panel. La selección se guarda al cambiar y el lienzo consulta actualizaciones cada 2,2 segundos mientras esté visible.

Los prototipos usan HTML autocontenido con Tailwind, Lucide y Chart.js locales. El panel limita el acceso de los iframes al almacenamiento y a recursos externos. Usa imágenes integradas si el cliente bloquea una URL. La extracción web y las revisiones requieren un navegador compatible instalado. El botón de detener cancela la reserva local. Si Codex sigue generando, se detiene desde el chat.

## Requisitos y revisión de frames

Impeccable solo interviene por petición explícita en el chat, al elegir un comando o al escribir su nombre exacto con barra. La revisión habitual funciona de forma independiente.

Codex interpreta el encargo y envía los requisitos en `riquex_begin` o `riquex_frame`. Los campos omitidos se conservan. Cada lista enviada sustituye la anterior y una lista vacía la retira. Ejemplo del campo `requirements` para una página que contiene un menú y animaciones de entrada y desplazamiento.

```json
{
  "goals": ["El titular presenta el producto y se puede leer al abrir el lienzo"],
  "responsive": true,
  "libraries": ["gsap", "ScrollTrigger", "lenis"],
  "motionTarget": "h1",
  "fonts": [{"family":"Manrope","selector":"h1","weight":700}],
  "interactions": [{"action":"click","selector":"#menu","expect":"#nav","visible":true}]
}
```

El kit local proporciona GSAP y ScrollTrigger 3.13.0, Lenis 1.3.17, Manrope e Inter latinas, Google Sans Flex y Google Sans Code. Llama a `rqLenis()` una vez en el prototipo para usar el ciclo de GSAP cuando esté disponible. Programa la animación y aplica la familia al elemento. Para otras fuentes incorpora el archivo autorizado con @font-face. El contexto editable conserva la fuente HTML sin expandir las dependencias del kit. La vista previa, la inspección y el HTML portátil las expanden al usarlas.

El navegador comprueba el DOM en el tamaño real. En equilibrado se añaden tamaños pertinentes si el diseño es adaptable y en exhaustivo se amplía la matriz. Las integraciones solicitadas se prueban en el tamaño del frame, en un iframe y en una copia independiente con acceso externo bloqueado. Las pruebas admiten click, focus, hover, Enter, Escape y Tab. El modelo evalúa los objetivos visuales y decide las correcciones. La ausencia de hallazgos solo cubre las pruebas realizadas.

Con un ticket activo, usa `riquex_review` con `inspect` y region CSS para pedir un recorte adicional si queda presupuesto. `patch` admite hasta dos rondas de corrección. El ticket cambia tras cada parche. `riquex_context` con id, ticket y match consulta el borrador sin publicar. `finish` concluye la revisión. Los diagnósticos de solo lectura conservan el original.

El resultado separa disponibilidad de calidad. `checked` indica comprobaciones completadas sin hallazgos pendientes, `pending` indica avisos, `incomplete` indica cobertura incompleta y `off` corresponde a la revisión desactivada. Ante una regresión crítica nueva confirmada, `restored` conserva la edición anterior y deja el último borrador recuperable con `riquex_context` y recovery=true. El resumen incluye tiempo de análisis, imágenes y caracteres de los cambios. Son indicadores locales y no equivalen a tokens facturados.

Para comprobar los 30 casos de calidad ejecuta `node --test runtime/quality.test.mjs` después de compilar. La prueba MCP completa necesita Codex instalado y permiso para iniciar un proceso local.


## Gestor híbrido de recursos

Cuando falta información sobre una API o su versión, Codex consulta el [MCP de Context7](https://context7.com/docs/resources/all-clients). Si el proceso de Riquex recibe `CONTEXT7_API_KEY`, `riquex_dependencies` también consulta directamente los paquetes sin configuración local o con otra versión. Envía el nombre público, la versión y una pregunta técnica genérica. Reutiliza las respuestas en memoria y deja las coincidencias ambiguas o los fallos de conexión a Codex. Sin esa clave se usa el MCP conectado en Codex. La documentación se mantiene separada del HTML y de los requisitos guardados.

El kit incluido continúa disponible sin conexión. Para añadir una dependencia pública, Codex usa `riquex_dependencies` antes de generar el frame o envía los mismos datos directamente en `requirements` de `riquex_frame`. Ejemplo de una solicitud al gestor.

```json
{
  "packages": [
    {"name":"swiper","expect":".swiper-initialized"},
    {"name":"dayjs","version":"1.11.23","global":"dayjs"}
  ],
  "fonts": [
    {"family":"Roboto","source":"fontsource","weight":700,"style":"italic","selector":"h1"},
    {"family":"Open Sans","source":"variable","weight":550,"selector":"p","subsets":["latin","latin-ext"]}
  ]
}
```

Los paquetes preparados son Three.js (`THREE`), Swiper (`Swiper` con estilos), Anime.js (`anime`), Matter.js (`Matter`) y Lottie Web (`lottie`). Para otros paquetes npm se admite una entrada JavaScript autónoma para navegador, con módulos relativos internos. Se puede elegir `global`, `entry` y hasta cuatro hojas CSS en `styles`. Si el paquete importa Node, depende de otros paquetes sin incluirlos o necesita recursos remotos, busca una distribución autónoma. No se ejecutan instaladores del paquete. En paquetes genéricos indica en `expect` un selector cuyo resultado visible cambie durante la llamada. Complementa ese selector con pruebas del comportamiento específico en `interactions`.

En la herramienta de resolución, las familias ajenas al kit se buscan por defecto en Fontsource. Dentro de `riquex_frame`, usa `source: "fontsource"` para WOFF2 de peso fijo o `source: "variable"` para el eje de peso variable. El peso predeterminado es 400 y el estilo normal. Selecciona los subconjuntos necesarios para los caracteres del texto. Para fuentes privadas usa `source: "local"` e incluye un @font-face autorizado. El navegador comprueba qué familia dibujó el texto, el peso y el estilo solicitado.

La primera resolución necesita acceso a registry.npmjs.org y envía el nombre público y la versión del paquete. Se verifica el SHA-512 publicado, la identidad, el aviso y la licencia declarada antes de empaquetar en memoria. El catálogo automático admite MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, Zlib, OFL-1.1 y CC0-1.0. Un hash válido no garantiza que el código de terceros sea seguro. Usa proveedores confiables. Los frames con JavaScript descargado restringen la carga de recursos mediante CSP. Usa recursos de imagen integrados.

La caché compartida queda en `~/.riquex-canvas-codex/dependencies` o debajo de `RIQUEX_CODEX_DATA`. El primer uso fija una versión y una huella por recurso. Para actualizar elige otra versión exacta y omite la huella anterior. La vista previa, las ediciones, las copias y la exportación reutilizan los archivos locales verificados. El HTML portátil los lleva integrados. Hay un límite de 8 MiB adicionales por frame y 256 MiB de caché. Al llenarse, se eliminan primero los archivos de descarga antiguos y se conservan los recursos compilados. Si no queda espacio, la nueva resolución falla sin reemplazar el diseño anterior.

Ejecuta `node --test runtime/resources.test.mjs` después de compilar para comprobar las rutas de éxito y error con un registro simulado y un navegador real.

## Motor de verificación automática

En cada revisión habilitada, el núcleo cruza los requisitos guardados con el código ejecutable, los estilos y el DOM del frame. Detectar una biblioteca en el HTML nunca autoriza descargarla. El modo de revisión desactivado sigue guardando sin comprobar. Impeccable en los frames sigue siendo opcional y explícito.

| Nivel | Evidencia |
| --- | --- |
| Universal | Versión, integridad y recursos en el gestor. En Chromium se comprueban disponibilidad, errores, conflictos, llamadas y resultado observable en reproductor y HTML portátil. Una llamada de un paquete desconocido sin evidencia del efecto se marca como parcial. |
| Especializado | GSAP mide movimiento y final de transiciones breves. Lenis mide scroll progresivo con rueda. ScrollTrigger mide progreso. Swiper prueba controles configurados, paginación interactiva y arrastre. Three.js prueba dibujo de escena, Chart.js datos y dibujo, Anime.js cambios en elementos, Matter.js tiempo y cuerpos, SplitType fragmentación y texto, Lottie avance visible. |
| Combinaciones | GSAP con Lenis, fuentes, Swiper o Three.js y Lenis con ScrollTrigger o Swiper. Los casos que dependen de una conexión explícita, como un evento de cambio de diapositiva, se activan al detectar esa conexión. |

Las pruebas automáticas de controles se limitan a una muestra de cuatro controles, dos formularios y tres carruseles. Se buscan respuestas observables, apertura y cierre, y rechazo nativo de campos obligatorios vacíos. Se omiten enlaces y botones de envío. El núcleo mantiene las comprobaciones de fuentes renderizadas, movimiento reducido, vista congelada y revisión de imágenes, contraste, solapamientos y recortes. Las pruebas funcionales usan el tamaño del frame. Las revisiones visuales cubren los tamaños del modo elegido.

Los perfiles son reglas locales en `runtime/verification-plan.mjs`, `observe.mjs`, `profiles.mjs` y `swiper.mjs`. El perfil de verificación de una biblioteca es independiente de la posibilidad de descargar un paquete concreto. Para Lottie hay un preset `lottie-web` con reproductor SVG ligero. Para un proveedor integrado de forma local y autorizada puede marcarse su script como `data-rq-vendor="SplitType"` antes del script que lo usa. Los paquetes sin aviso de licencia siguen excluidos del gestor.

El campo `verification` cuenta `verified`, `partial`, `failed` y `unverified` y muestra los milisegundos técnicos. `checks` agrupa resultados coincidentes como `Player+HTML`. La cobertura parcial o no comprobada impide concluir con calidad `checked`. La validación no demuestra todos los recorridos posibles. Añade los resultados específicos del encargo en `expect` e `interactions`.

El navegador compartido usa contextos aislados en paralelo para el análisis visual y las pruebas independientes. Las acciones que modifican una misma página se ordenan para evitar interferencias. Cada conversación conserva hasta 24 resultados técnicos satisfactorios durante dos minutos. Se pueden reutilizar en el mismo frame sin cambios o tras cambios simples de colores opacos en CSS. Cambios de código, tamaños, requisitos o recursos invalidan la coincidencia. El DOM y las capturas se vuelven a comprobar. Ante hallazgos visuales, revisiones manuales o comparación con la versión anterior se ejecutan pruebas nuevas. `cached: true` señala reutilización. El motor local no llama a un modelo de IA.

Ejecuta `node --test runtime/verification.test.mjs` tras compilar. El ensayo opcional `node runtime/benchmark.mjs --download` usa paquetes públicos en un espacio temporal y excluye el tiempo de descarga. Para repetirlo sin red, establece `RIQUEX_BENCH_CACHE` con la ruta a una caché de prueba ya preparada y omite `--download`.

## Modo desarrollador

En Ajustes → Desarrollo, activa Modo desarrollador en el panel que quieras actualizar. Necesitas las dependencias de desarrollo instaladas. Con ambos motores, Vite se ejecuta en un proceso de Node independiente. La configuración AOT guarda la ruta de Node en `RIQUEX_NODE`. Guarda cambios en `packages/canvas-ui/src`. Vite compila en memoria y el panel consulta las novedades por MCP cada segundo mientras está visible. No requiere abrir puertos.

Los cambios CSS se aplican en la vista actual. Los cambios JavaScript vuelven a montar React y pueden cerrar menús o descartar borradores. Los frames guardados se conservan. Al desactivar el modo se mantiene la última vista hasta volver a abrir el panel. El proceso de compilación se apaga tras 15 segundos sin consultas. Para publicar la versión estable ejecuta `pnpm build` y reinicia el complemento. Los cambios del servidor MCP y del empaquetador quedan fuera de la recarga en vivo.
