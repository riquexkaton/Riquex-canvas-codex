# Riquex Canvas · Segunda auditoría del panel

**18/20, cinco puntos más que en la [auditoría inicial](AUDITORIA.md).** Los ocho defectos se corrigieron y se volvieron a probar en el panel compilado. El cambio más importante es que el reintento conserva el frame y las referencias. La mejora de rendimiento más clara se observó al activar comentarios en un lienzo con 20 frames.

## Comparación de los mismos flujos

| Área | Antes | Ahora | Evidencia |
| --- | ---: | ---: | --- |
| Accesibilidad | 2/4 | 3/4 | Se puede recorrer Categoría, abrir un comentario y volver con el teclado. Los errores de creación son accesibles y el foco llega a Reintentar. Falta validación con lector de pantalla. |
| Rendimiento | 3/4 | 3/4 | Al activar comentarios se mantuvieron cuatro documentos activos en la prueba con 20 frames. Falta medir memoria y latencia en proyectos complejos para justificar la puntuación máxima. |
| Tema visual | 4/4 | 4/4 | Se conservaron Caelestia, los colores del tema y las curvas de las superficies. Se midió el contraste en los estados de error y selección. |
| Adaptación a distintos tamaños | 2/4 | 4/4 | La lista, los hilos largos y las acciones probadas caben en 320×340. Los marcadores mantienen su tamaño al reducir el zoom. Se comprobó el gesto de cancelación con ratón y entrada táctil simulada. |
| Integridad de la implementación | 2/4 | 4/4 | Los reintentos conservan su destino. Las confirmaciones tardías respetan el nuevo borrador y los gestos cancelados no modifican el comentario. |
| **Total** | **13/20** | **18/20** | **+5 puntos sobre 20** |

| Hallazgos abiertos en el alcance revisado | P0 bloqueantes | P1 importantes | P2 secundarios | P3 de acabado |
| --- | ---: | ---: | ---: | ---: |
| Antes | 0 | 5 | 3 | 0 |
| Ahora | 0 | 0 | 0 | 0 |

La nota es una valoración técnica de los flujos revisados con la misma escala de la primera auditoría. El resultado 8/8 indica cuántos defectos concretos dejaron de reproducirse. La tasa de éxito del motor al corregir otros diseños se mide por separado.

## Cinco problemas importantes corregidos

| Caso | Qué se volvió a probar | Resultado observado | Implementación |
| --- | --- | --- | --- |
| 1. Reintentar una edición | Fallo de envío con texto, imagen, referencia y un destino manual. Dos pulsaciones de Intro y una respuesta tardía. | El segundo envío coincide con el primero, incluido `edit / [r1] / ejemplar`. La doble pulsación no duplica la petición. El borrador siguiente permanece intacto. | [BottomPromptBar](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/BottomPromptBar.tsx#L356) |
| 2. Restaurar y sincronizar la selección | Recarga con referencias fijadas, modo inspiración, móvil e interactividad desactivada. Fallo de escritura y cambios de selección durante un envío. | El primer envío conserva los valores válidos y excluye los elementos borrados. Tras el fallo, la siguiente sincronización reintenta el estado más reciente sin exigir otra selección. | [useCanvasSocket](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/hooks/useCanvasSocket.ts#L112) |
| 3. Elegir categoría con teclado | Intro, flecha abajo e Intro desde «Otro». También Inicio, Fin, Escape, Tab y selección con ratón. | Se selecciona «Página completa». El foco se mantiene en el selector, la opción activa queda a la vista y Escape conserva el valor confirmado. Se comprobó el guardado. | [CaelestiaSelect](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/CaelestiaSelect.tsx#L122) |
| 4. Cancelar un arrastre | Mover y cancelar marcadores de frame y lienzo. Repetir con entrada táctil simulada. Completar un arrastre de control. | Las cancelaciones devuelven el marcador a su sitio con cero escrituras y conservan el anclaje. El arrastre confirmado genera una única actualización. | [CommentPinsLayer](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/CommentPinsLayer.tsx#L121) |
| 5. Alcanzar el último comentario | Doce comentarios, Tab hasta el último, Intro, respuesta y Escape. Ampliación del caso con un hilo largo en 320×340. | El último botón cabe y abre el hilo correcto. El foco llega a la respuesta y vuelve al control al cerrar. La barra lateral se desplaza por separado. El cuadro de respuesta queda por encima de la barra inferior. | [TopShellDrawer](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/TopShellDrawer.tsx#L366), [CommentThreadPopover](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/CommentThreadPopover.tsx#L257), [barra lateral](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/index.css#L125) |

## Tres problemas secundarios corregidos

| Caso | Antes | Resultado observado | Implementación |
| --- | --- | --- | --- |
| 6. Error al crear un frame | El formulario quedaba sin explicación. | En blanco y con IA se conserva la información, se muestra un aviso y se enfoca Reintentar. El reintento repite los mismos datos y bloquea solicitudes simultáneas. El contraste mínimo medido fue 7,63 a 1 en el aviso y 12,15 a 1 en el indicador de foco. | [NewPrototypeModal](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/NewPrototypeModal.tsx#L109) |
| 7. Carga masiva al comentar | Pulsar C hacía pasar de 4 a 20 documentos activos. | Con 20 frames y miniaturas disponibles, al pulsar C se mantienen 4 documentos activos, tanto al 15 % como al 18 % de zoom. Son 16 menos que antes en ese punto. El primer toque sobre una miniatura localiza el elemento. Volver a V cancela una selección en espera y N permite una nota libre. | [ArtboardNode](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/ArtboardNode.tsx#L129), [puente](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/bridge/src/index.ts#L451) |
| 8. Marcadores demasiado pequeños | El área se reducía a 4,8 × 4,8 px al 15 % de zoom. | Se midieron al menos 32 × 32 px con ratón y 44 × 44 px con puntero táctil. Doce marcadores sobre el mismo elemento quedaron separados en un frame de 1200×780 al 15 % con ratón. El ajuste visual no altera sus coordenadas guardadas. | [CommentPinsLayer](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/packages/canvas-ui/src/components/CommentPinsLayer.tsx#L41) |

## Qué se verificó

- Se compilaron el panel y el ejecutable de Windows con `pnpm run build`. La suite completa pasó con **146 de 146 pruebas**, sin omisiones, al ejecutar `pnpm test`. Las pruebas usaron Chromium y espacios de trabajo aislados, sin modificar los frames de la conversación.
- Las **14 pruebas nuevas** se repiten con `node --test runtime/panel-comments.test.mjs runtime/panel-forms.test.mjs runtime/panel-pins.test.mjs runtime/panel-sync.test.mjs`. Se actualizó además la prueba de [virtualización](https://github.com/riquexkaton/Riquex-canvas-codex/blob/3bbd6a9e232b57671476c781fd099c2f08f787df/runtime/workspaces.test.mjs#L338) para exigir que la miniatura se conserve hasta señalarla y comprobar entonces el contenido real del documento.
- Se revisaron capturas en 320×340, 320×720, 360×640, 380×720, 820×340, 1280×720 y 1280×800 según el flujo. Se probaron el foco, el contraste, la selección, el error, el reintento y la cancelación.
- El detector de Impeccable sobre archivos modificados emitió 40 avisos orientativos preexistentes. Los 25 de la primera revisión siguen en el inspector. Al incluir la hoja de estilos general aparecieron otros 15. En total hay 36 radios previstos por el diseño, tres usos de negro en máscaras y una curva de animación del control deslizante. Ningún aviso corresponde a las líneas nuevas.
- Se mantuvieron los comportamientos que ya funcionaban, como guardar y enviar comentarios por lote, detectar sustituciones de fuentes y conservar el reloj compacto con frames fuera de vista.

## Límites y siguiente control

Se simuló el tacto en Chromium. Quedan por validar un dispositivo físico y un lector de pantalla. La medición de documentos activos usa páginas sencillas y miniaturas simuladas. Los frames con anclajes al DOM pueden requerir su documento para medir posiciones. Si un frame es demasiado pequeño para separar todos sus marcadores, la lista de comentarios ofrece acceso alternativo.

Para medir el rendimiento en uso real conviene repetir el caso de 20 frames con páginas pesadas, cronometrar el primer comentario y medir memoria. Para comparar versiones, repetir `$impeccable audit` con los mismos tamaños y finalizar la revisión visual con `$impeccable polish`.
