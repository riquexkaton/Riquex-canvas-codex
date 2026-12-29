# Riquex Canvas · Auditoría del panel y las revisiones

> **Informe inicial.** Los cinco problemas importantes y los tres secundarios de este documento se corrigieron después. La [segunda auditoría](REAUDITORIA.md) detalla las pruebas y la evolución de 13/20 a 18/20.

El panel mantiene una identidad visual coherente. La principal debilidad es la pérdida de contexto entre lo que eliges en pantalla y lo que recibe el motor después de un fallo. El primer cambio recomendado es conservar la edición completa al reintentarla.

| Área del panel | Puntos | Evidencia en los flujos revisados |
| --- | ---: | --- |
| Accesibilidad | 2/4 | El aviso de fuente tiene contraste y foco legibles. Hay opciones que el teclado no alcanza. |
| Rendimiento | 3/4 | Las miniaturas reducen los documentos activos. Comentar puede volver a cargarlos todos. |
| Tema visual | 4/4 | El inspector conserva los colores y formas de Caelestia. |
| Adaptación a distintos tamaños | 2/4 | En el panel bajo quedan comentarios fuera del área desplazable. A poco zoom los marcadores son difíciles de pulsar. |
| Integridad de la implementación | 2/4 | Se puede perder el destino de la edición o el anclaje de un comentario. |
| **Total** | **13/20** | **Aceptable, con problemas importantes que resolver.** |

La puntuación corresponde a los flujos inspeccionados tras las correcciones. Es una valoración técnica orientativa. Los ocho hallazgos abiertos se distribuyen en **0 P0 bloqueantes, 5 P1 importantes, 3 P2 secundarios y 0 P3 de acabado**. Se cuentan por separado de los defectos ya corregidos.

## Qué cambió en esta revisión

| Problema reproducido | Corrección | Prueba |
| --- | --- | --- |
| El reloj reaparecía en el centro al sacar el último frame de la vista. | Su estado depende de los frames de la conversación. El observador de visibilidad solo controla la entrada visual. | Al 15 % de zoom y con el frame fuera de pantalla, el reloj queda compacto o se oculta si falta espacio. Al borrar el último frame vuelve al centro. |
| Una miniatura podía guardar la tipografía de sustitución. | Se espera la carga tipográfica con un límite de tiempo. Se evita guardar una miniatura fallida o incompleta. | Con WOFF2 retrasada 1,8 s la altura inicial era de 768 px. Tras el cambio coincide con la captura de referencia de 337 px, píxel por píxel. |
| Una fuente podía figurar en el CSS sin dibujar el texto. | En la revisión, Chromium comprueba qué familias aportan los caracteres y contrasta peso y estilo con las variantes cargadas. Se verifican también estilos en línea, variables, abreviaturas CSS y títulos divididos en palabras. | Se detectaron sustituciones, cobertura parcial de caracteres y cursiva simulada. El inspector mantiene visible la familia pedida y avisa de posibles sustituciones. |
| Algunas versiones de Fontsource sin los antiguos archivos de metadatos quedaban rechazadas. | El gestor valida los descriptores de las hojas CSS y los WOFF2 del paquete. Se distinguen nombres compuestos, como Inter Tight e Inter. | Roboto Mono 400 e Inter Tight 650 variable, ambas en la versión 6.0.1, se cargaron en el reproductor y el HTML portátil. |
| Una librería podía parecer funcional por estar disponible o por un cambio ajeno a ella. | Se pide el efecto esperado en el elemento correspondiente. El motor contrasta llamadas, cambios visibles y respuestas a interacciones en ambas vistas. Un efecto sin atribución suficiente queda pendiente de verificar. | Se probaron API sin uso, un resultado estático, sustituciones del elemento, scripts inaccesibles, botones sin respuesta y carruseles sin movimiento visible. |
| La revisión podía mezclar problemas de dos vistas, perder el tamaño afectado o descartar una corrección buena. | Se diferencian prueba, documento, selector, gravedad y tamaño. Se puede recortar el tamaño exacto y añadir recursos verificados durante una corrección. Ante una regresión crítica se conserva el último pase limpio compatible o se compara con el original. | Se reprodujeron una regresión exclusiva del reproductor, un recorte a 390×820 y un segundo parche que rompía un pase correcto. El borrador descartado queda recuperable. |

También se corrigieron los selectores ambiguos en los diagnósticos visuales y el tratamiento del contraste con colores OKLCH, transparencia y texto de gran tamaño.

### Resultado del ensayo de corrección

Se preparó una página con Anime.js, dos fuentes omitidas y un título que se desplazaba 40 px fuera del ancho del frame. Se ejecutó por MCP con Node y con el ejecutable de Windows en espacios temporales.

| Pase | Hallazgos pendientes | Resultado |
| --- | ---: | --- |
| Inicial | 5 | Arial y Consolas sustituían las dos familias en dos vistas. También había un desborde. |
| Primer parche | 1 | Se incorporaron las fuentes resueltas sin cambiar el HTML. Se mantuvo el diagnóstico del desborde. |
| Segundo parche | 0 | Se ajustó el ancho del título y se volvió a probar la animación. Se verificaron ocho comprobaciones técnicas. |

El ensayo cerró cinco hallazgos y no introdujo otros. **Este resultado describe un caso controlado.** Para medir el éxito del producto conviene comparar la misma colección de frames antes y después de cada versión. Registrar la proporción con calidad `checked` tras el primer y el segundo parche, las regresiones y las revisiones incompletas por separado. Excluir las revisiones desactivadas y conservar los casos incompletos como tales. `metrics.corrections` informa de los hallazgos iniciales, pendientes, resueltos, introducidos o sin verificar. Un único defecto puede generar varios hallazgos en vistas distintas.

## Hallazgos abiertos del panel

Las rutas de esta sección parten de `packages/canvas-ui/src/`. Los fallos de envío se simularon en un entorno aislado. Las líneas se refieren al código auditado.

### P1 · Prioridad alta

1. **Reintentar una edición puede perder el frame y las referencias.** Integridad. `components/BottomPromptBar.tsx` líneas 439–469 y 526–539. Seleccionar Editar, fijar una referencia, provocar un fallo de envío y reintentar. El texto y los adjuntos vuelven, pero el reintento pasó de `edit / [r1] / ejemplar` a `auto / [] / null`. Se puede generar otro diseño o aplicar criterios diferentes. Conservar el pedido completo hasta la confirmación y restaurarlo si el usuario no lo sustituyó. Verificar que ambos envíos lleven el mismo destino. `$impeccable harden`.
2. **La selección que recibe Codex puede diferir de la visible.** Integridad. `hooks/useCanvasSocket.ts` líneas 140–147 y 198–203. Recargar con una referencia fijada, modo inspiración, móvil e interactividad desactivada. El primer envío volvió a los valores predeterminados. En otra prueba, al fallar el envío de contexto, dos consultas correctas posteriores dejaron la selección remota vacía. Restaurar todas las preferencias antes del primer envío y reintentar solo el contexto más reciente pendiente de confirmación. `$impeccable harden`.
3. **El selector de categoría no avanza con el teclado.** Accesibilidad, WCAG 2.1.1. `components/CaelestiaSelect.tsx` líneas 75–115. Abrir Referencias → Ver ficha → Editar → Categoría. Con Intro, flecha abajo e Intro se mantuvo «Otro» entre 15 opciones. Con el ratón sí se pudo elegir «Página completa». Inicializar el índice al abrir y mantener disponible la opción activa mediante `aria-activedescendant`. `$impeccable harden`.
4. **Cancelar un arrastre puede desvincular un comentario de su elemento.** Integridad. `components/ArtboardNode.tsx` líneas 816–853 y 892, `components/CommentPinsLayer.tsx` líneas 87–101 y 127. Tras arrastrar un marcador anclado y simular `pointercancel`, se envió `anchorType: artboard` con `clearDom: true`. El comentario pierde el selector que le permitía seguir al elemento. Separar la cancelación de la confirmación, devolver el marcador al origen y verificar que no se envíe ninguna escritura. `$impeccable harden`.
5. **En un panel bajo quedan comentarios inaccesibles.** Adaptación y accesibilidad, WCAG 2.1.1. `components/TopShellDrawer.tsx` líneas 295, 341, 386 y 424–432. Con 12 comentarios en 820×340 y el desplazamiento al máximo, la última fila ocupaba la zona entre 393 y 426 px. El área visible acababa en 328 px. Las filas tampoco admitían foco con Tab. Limitar el cajón a la altura disponible, hacer desplazable el contenido y usar controles navegables con teclado. `$impeccable adapt`.

### P2 · Prioridad secundaria

6. **Un fallo al crear un prototipo deja el formulario sin explicación.** Accesibilidad. `components/NewPrototypeModal.tsx` líneas 146–167. Hacer fallar la petición de creación conserva el campo, pero no indica si es necesario reintentar. Mostrar un aviso accesible, conservar los datos y permitir un reintento único. `$impeccable harden`.
7. **El modo de comentarios puede cargar todos los frames.** Rendimiento. `components/ArtboardNode.tsx` líneas 157–170 y `hooks/useBoardViewport.tsx` líneas 14 y 61. Con 20 frames sencillos y miniaturas emuladas al 18 %, había cuatro documentos activos y 16 imágenes. Al pulsar C había 20 documentos activos. Al volver con V se recuperó la distribución inicial. Medir tiempo y memoria con páginas complejas y activar bajo demanda el frame que se está comentando. La prueba midió cantidad de documentos, sin estimar latencia. `$impeccable optimize`.
8. **Los marcadores se vuelven difíciles de pulsar al alejarse.** Adaptación. `components/CommentPinsLayer.tsx` líneas 87–127 y `components/ArtboardNode.tsx` líneas 816–853. Al 15 % de zoom, el área observada se redujo a 4,8 × 4,8 px. Compensar el zoom en el área interactiva y comprobar el espaciado entre marcadores próximos. Revisar las excepciones de WCAG 2.5.8 antes de clasificarlo como incumplimiento. `$impeccable adapt`.

### Patrones y puntos fuertes

- Los fallos más peligrosos ocurren al dar por confirmada una operación que todavía puede fallar o cancelarse. El estado confirmado, la edición en curso y el reintento deben poder distinguirse.
- El panel usa los componentes y colores de Caelestia de forma coherente. El detector señaló 25 radios preexistentes en `components/format/controls.css`. Se conservaron según `DESIGN.md`. No se cuentan como defectos.
- La separación entre vista previa, documento guardado y copia de prueba permite verificar interacciones sin alterar los diseños. El ahorro de documentos activos mediante miniaturas funciona en modo selección.

## Cobertura y límites

- La compilación terminó correctamente. Pasaron las 132 pruebas de la suite sin omisiones y los 11 escenarios del ensayo adicional sin hallazgos. La compilación mantiene avisos sobre el tamaño del paquete y módulos opcionales en el ejecutable de Windows.
- Se probó el panel compilado en Chromium con espacios temporales. Se revisaron el reloj y el inspector en 1280×800, 380×720 y 320×720 según el estado. Se verificaron rueda, desplazamiento, teclado, foco visible y contraste del aviso de al menos 4,5 a 1. También se emuló un panel bajo de 820×340 y la cancelación del puntero.
- La revisión técnica examina texto del DOM con hasta seis muestras por variante y 96 elementos en total. El aviso de formato compara medidas del texto y puede ser impreciso. No se certifican todos los alfabetos, texto en imágenes o canvas, sistemas operativos ni librerías con efectos asíncronos propios.
- Las pruebas funcionales usan el tamaño del frame. Los otros tamaños aportan pruebas visuales según el modo. Una revisión desactivada omite las pruebas. El modo económico puede terminar con evidencia incompleta después de corregir.
- Quedan pendientes la comprobación con lector de pantalla, dispositivo táctil físico y el panel ya abierto en Codex tras reiniciar el complemento. No se modificaron frames existentes.
- Para repetir las pruebas, compilar con `pnpm run build` y ejecutar `pnpm test`. El ensayo adicional `node runtime/benchmark.mjs --download --fonts` usa paquetes públicos y requiere que las dos familias de prueba estén ausentes del sistema. La variante sin red está documentada en el README.

## Orden recomendado

1. **P1** — `$impeccable harden` para recuperar el contexto de edición, corregir el selector y respetar la cancelación de arrastres.
2. **P1** — `$impeccable adapt` para que el último comentario sea accesible en un panel bajo.
3. **P2** — `$impeccable harden` para los errores de creación y `$impeccable adapt` para el área interactiva de los marcadores.
4. **P2** — `$impeccable optimize` para limitar los documentos activos al comentar.
5. Repetir `$impeccable audit` con los mismos casos y cerrar con `$impeccable polish`.
