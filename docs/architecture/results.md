# Resultados de la migración

Las mediciones corresponden a la migración de `80833fe`. Comparamos la extensión con [3bbd6a9](https://github.com/riquexkaton/Riquex-canvas-codex/tree/3bbd6a9e232b57671476c781fd099c2f08f787df) en Windows con Node 24.12.0, el ejecutable Bun AOT y Chromium sin ventana. El [protocolo](benchmarks.md) explica qué se puede repetir desde una copia limpia. El [mapa de lectura](overview.md) permite entrar por síntoma.

## Cambios de arquitectura

La extensión sigue siendo un monolito modular. Se mantienen los cinco paquetes, el despliegue local, los mensajes MCP y los datos en disco. Separamos las reglas de comprobación y de publicación del navegador y de los archivos. Las solicitudes MCP y las del panel de recuperación pasan por [el mismo despachador](../../runtime/transport/panel.mjs). El panel mantiene una sola selección y un solo historial de prototipos.

| Medida de fuentes | Antes | Ahora |
| --- | ---: | ---: |
| Módulos propios de producto | 85 | 230 |
| Líneas físicas | 25.328 | 26.998 |
| Mayor archivo en líneas | 2.552 | 713 |
| Ciclos de importaciones ejecutables | 1 | 0 |
| Archivos que importan el estado del panel en ejecución | 26 | 20 |
| Vistas TSX que acceden al estado directamente, sin contar el arranque | 21 | 0 |
| Suites clasificadas de la extensión | 24 | 30 |

Contamos JS, MJS, TS y TSX de los paquetes y del runtime, incluidas declaraciones y el ensamblado del kit. Se excluyen pruebas, datos de prueba y bancos de evaluación. Hay tres consumidores adicionales que solo importan tipos del estado. El grafo analiza rutas estáticas. Las pruebas de contrato y navegador cubren los mensajes y los scripts inyectados.

Al separar las operaciones y comprobar sus límites aumentó el total de líneas. La tabla muestra el tamaño de cada punto de entrada. Más abajo se mide cuánto hay que leer al empezar una tarea, incluidos otros archivos y pruebas.

| Archivo de partida | Líneas antes | Líneas ahora | Dónde continuar |
| --- | ---: | ---: | --- |
| [urlExtractor.ts](../../packages/server/src/urlExtractor.ts) | 2.552 | 7 | [Navegador y auditoría](../../packages/server/src/browser/) |
| [ReferencesDrawer.tsx](../../packages/canvas-ui/src/features/references/ReferencesDrawer.tsx) | 1.945 | 171 | [Catálogo, extracción y guardado](../../packages/canvas-ui/src/features/references/) |
| [controls.js](../../packages/canvas-ui/src/features/format/controls.js) | 1.256 | 78 | [Inspector y validación](../../packages/canvas-ui/src/features/format/) |
| [BottomPromptBar.tsx](../../packages/canvas-ui/src/features/prompt/BottomPromptBar.tsx) | 1.095 | 275 | [Preparación y envío](../../packages/canvas-ui/src/features/prompt/) |
| [core.mjs](../../runtime/core.mjs) | 569 | 57 | [Espacios](../../runtime/workspace/) y [rutas](../../runtime/transport/) |
| [review.mjs](../../runtime/review.mjs) | 418 | 7 | [Reserva, decisión y publicación](../../runtime/review/) |

## Comportamientos protegidos

- El formato contrasta el HTML original y los parches MCP comprueban la versión. Comparten [la escritura final](../../runtime/frames/save.mjs). Ante un conflicto se puede copiar el borrador local antes de descartarlo. Player espera a que llegue el documento del reinicio antes de sustituir la vista.
- [La revisión](../../runtime/review/session.mjs) reserva dentro de la cola, mide fuera y vuelve a validar antes de guardar. Al cancelar se cierran las páginas de la revisión. Se descarta una captura si se editó el frame entretanto, incluso si el archivo sigue midiendo lo mismo. La recuperación que descarta la edición queda separada de los aciertos.
- El diagnóstico conserva el código del problema al cambiar la traducción. La decisión de restablecer compara los mismos campos antes y después del clic. La de fuentes contrasta glifos y familia. Las bibliotecas tienen que producir el efecto pedido. Una comprobación parcial sigue visible.
- El reloj se mantiene compacto mientras exista algún frame, incluso si todos quedan fuera del área visible. Al extraer otra página, las respuestas tardías de la anterior ya no cambian la selección. Si la revisión de base de las referencias no coincide, pide el catálogo completo.

## Verificación funcional

El proyecto y la copia limpia pasaron **324/324** pruebas de la extensión, sin omisiones, y produjeron el mismo HTML compilado del panel. La batería de partida tenía 241 pruebas. La repetición se hizo en una copia sin archivos privados, con las versiones de dependencias fijadas. También pasaron **12/12** pruebas de las herramientas de arquitectura y las comprobaciones de tipos. Los comandos del [flujo de integración continua](../../.github/workflows/canvas.yml) se comprobaron en local. Falta ejecutarlo en GitHub Actions tras publicar los cambios.

| Matriz | Node | AOT | Qué mide |
| --- | ---: | ---: | --- |
| Detección | 35/35 | 35/35 | Se señaló el fallo previsto |
| Propuestas automáticas | 30/35 | 30/35 | Corrección sin dar al motor la solución |
| Soluciones de referencia | 63/63 | 63/63 | 12 encargos interpretados, 35 parches conocidos y 16 controles sanos |
| Cuatro documentos de la última auditoría | 8/8 | 8/8 | Cuatro vistas limpias y cuatro reparadas |
| Información local sin historial | 6/6 | 6/6 | Una variante limpia y cinco reparadas |
| Cuatro documentos ya corregidos | 8/8 | 8/8 | Escritorio y móvil, incluidas las versiones del editor y Global’s |
| Estrés | 8/8 | 8/8 | Ocho reparaciones verificadas |

Se conservaron las huellas de las entradas y los resultados individuales, incluidos los fallos. La tasa de autocorrección sigue en **85,7 %**. Los cinco casos pendientes necesitan la foto original, el efecto esperado de dos botones, el código de una dependencia o la inicialización que falló. Un efecto de puntero o un cambio de reloj por sí solos no demuestran una acción al pulsar.

Los bancos de detección, propuestas y soluciones se solapan. Sumar sus aciertos inflaría el resultado. Los ensayos de documentos repiten materiales anteriores en copias privadas. El repositorio incluye [equivalentes sintéticos](../../runtime/engine-cases.test.mjs) para las ediciones, los indicios locales y los controles negativos.

Se verificaron capturas del panel a 320, 390, 768 y 1280 px. Las pruebas cubren teclado, foco, contraste, selección, pines, referencias, reintentos, salida del último frame del área visible y conflictos de formato en el lienzo y en Player.

En otra prueba se escribió un proyecto temporal con el ejecutable de partida. Después de editarlo con cada motor se volvió a abrir en ese ejecutable. Se conservaron el HTML, la versión, los ajustes, la selección, el comentario y la referencia fijada. Se rechazó el intento de escribir sobre la versión antigua.

### Uso y conservación de las ediciones

- Cada motor acertó los **13 restablecimientos** y los **seis controles negativos**. En 2.100 variantes de selectores solo se propusieron los dos parches admitidos. Se mantuvo el mismo HTML al repetir la corrección de los cuatro documentos.
- Los documentos corregidos pasaron 24 recorridos y 102 comprobaciones por motor en Player y HTML a 1200 × 780, 390 × 820 y 768 × 900. Las seis ediciones con historial pasaron otros 24 recorridos y 96 comprobaciones por motor en los dos primeros tamaños.
- La propuesta incluye la regla, la versión y la evidencia. Esta información añadió de 45 a 72 bytes por propuesta en las seis ediciones. Las precondiciones se conservan localmente. Las imágenes grandes se recuperan con el identificador del pase.
- El [banco de integraciones](../../runtime/benchmark.mjs) pasó los 11 escenarios con una caché local de paquetes y fuentes. Se probaron Inter Tight, Roboto Mono, Manrope, GSAP, Lenis, Swiper, Anime.js, Matter.js, Three.js, Lottie y Chart.js. En el caso combinado de fuentes y Anime.js quedaron cinco hallazgos al empezar, uno de desbordamiento tras reparar las fuentes y ninguno después del segundo parche.

## Lectura por tarea

El [índice](tasks.json) tiene 12 tareas y 35 ubicaciones comprobadas. El comando `pnpm run map fuentes` localiza los símbolos actuales y sus pruebas. El banco `pnpm run bench:reading --verify-base` contrastó los tamaños históricos con Git.

| Medianas | Antes | Ahora |
| --- | ---: | ---: |
| Archivos de implementación | 3 | 3 |
| Bytes de implementación | 56.296,5 | 11.873 |
| Bytes de la primera suite | 7.917,5 | 7.318 |
| Bytes de documentación y consulta | 2.903 | 7.405 |
| Bytes totales por tarea | 65.855,5 | 28.537,5 |

La mediana total se redujo un **56,7 %** y la del código un **78,9 %**. La documentación creció. Cada mediana se calcula por separado. El banco da al punto de partida la ruta correcta sin cobrar búsquedas y carga en la versión nueva la guía, las instrucciones y la consulta al mapa.

| Tarea del mapa | Bytes antes | Bytes ahora | Reducción |
| --- | ---: | ---: | ---: |
| `fuentes` | 40.021 | 25.701 | 35,8 % |
| `paquetes` | 44.351 | 32.029 | 27,8 % |
| `acciones` | 54.165 | 21.950 | 59,5 % |
| `revision` | 50.055 | 28.516 | 43 % |
| `recortes` | 164.760 | 48.711 | 70,4 % |
| `miniaturas` | 148.386 | 25.837 | 82,6 % |
| `reloj` | 29.349 | 28.559 | 2,7 % |
| `formato` | 95.269 | 32.268 | 66,1 % |
| `referencias` | 277.282 | 33.479 | 87,9 % |
| `sincronizacion` | 61.019 | 27.671 | 54,7 % |
| `encargo` | 90.453 | 31.336 | 65,4 % |
| `comentarios` | 70.692 | 22.708 | 67,9 % |

El reloj ya tenía una ruta corta y la guía adicional consume casi todo el ahorro. Las mayores diferencias se observaron en referencias y miniaturas. También se probaron cuatro variantes cuyos identificadores y símbolos no aparecen en el índice. Cubren dos solapamientos sobre el mismo título, una edición externa con idéntica longitud, el uso de una propuesta caducada y un catálogo recibido con otra revisión de base.

Las cifras son bytes UTF-8 normalizados a LF. Falta ejecutar el [ensayo independiente](evaluation.md) de 192 sesiones con la misma configuración para medir localización, tokens y éxito del primer parche. Las cuatro variantes comprueban el comportamiento del código y la resolución de los símbolos. No permiten deducir cómo rendirá un modelo.

## Vista general

Para 20 diseños distintos y caché fría, la mediana del tiempo hasta completar todas las tarjetas montadas pasó de **5.010,9 a 2.017,3 ms** con un panel. Equivale a un descenso del **59,7 %** frente a la meta del 25 %. Con dos conversaciones la reducción fue del **51,9 %**, tomando el panel más lento.

El control conserva la espera de red y 64 entradas de caché. La nueva versión comprueba la estabilidad del documento estático, las fuentes y las imágenes. Si el contenido requiere ejecución dinámica o la comprobación de estabilidad falla, conserva la espera de red. La caché limita cada espacio a 128 imágenes y 8 MiB de datos codificados. Las dos variantes usan la misma compilación del panel. La comparación incluye tanto la espera como la política de caché.

Se hicieron diez pares por escenario en orden alterno, con 360 observaciones de panel en total. Los tiempos están en milisegundos. Cada celda de tiempos muestra el mínimo, la mediana y el p95. Con diez pares el p95 coincide con el máximo. La última columna cuenta los pares donde la versión nueva terminó antes.

| Paneles × diseños · caché | Control | Versión nueva | Reducción mediana | Pares |
| --- | ---: | ---: | ---: | ---: |
| 1 × 20 · fría | 4.982,6 / 5.010,9 / 5.032,6 | 1.989,5 / 2.017,3 / 2.067,9 | 59,7 % | 10/10 |
| 1 × 20 · caliente | 534,3 / 558,5 / 565,5 | 528,7 / 555,6 / 564,6 | 0,5 % | 6/10 |
| 1 × 50 · fría | 14.365,1 / 14.662,7 / 14.942 | 5.104,3 / 5.247,1 / 5.414,1 | 64,2 % | 10/10 |
| 1 × 50 · caliente | 588,8 / 593 / 633 | 589,9 / 597,6 / 624,5 | -0,8 % | 4/10 |
| 1 × 100 · fría | 29.832,7 / 30.278,6 / 31.080,2 | 10.468,8 / 10.592,8 / 10.814,2 | 65 % | 10/10 |
| 1 × 100 · caliente | 28.316,5 / 28.671,4 / 29.789,1 | 680,8 / 686,8 / 710,2 | 97,6 % | 10/10 |
| 2 × 20 · fría | 5.923 / 6.074 / 6.206,1 | 2.875,8 / 2.922,6 / 3.001,7 | 51,9 % | 10/10 |
| 2 × 20 · caliente | 516,5 / 584,2 / 619,1 | 577,2 / 584,3 / 595,9 | 0 % | 5/10 |
| 2 × 50 · fría | 15.916,9 / 18.049,7 / 18.098,6 | 8.079,3 / 8.208,1 / 8.510,8 | 54,5 % | 10/10 |
| 2 × 50 · caliente | 614,5 / 624,7 / 650,2 | 619,2 / 625,7 / 632,4 | -0,2 % | 3/10 |
| 2 × 100 · fría | 29.656,9 / 30.595,6 / 37.394,6 | 16.649,4 / 16.902,1 / 17.020,1 | 44,8 % | 10/10 |
| 2 × 100 · caliente | 30.219,3 / 37.274,9 / 37.366,2 | 753,4 / 1.207,3 / 1.528,8 | 96,8 % | 10/10 |

Con la caché caliente y 100 diseños, la mediana de capturas por apertura de un panel pasó de 84 a 0. Con 50 diseños ambas versiones pudieron reutilizar las miniaturas. En caliente, la mediana de carga de 50 diseños aumentó 4,6 ms con un panel y 1 ms con dos paneles. Con 20 diseños y dos paneles la diferencia fue de 0,1 ms. La muestra local permite ver la dispersión y los casos más lentos. No garantiza un tiempo de respuesta en otros equipos.

### Primera miniatura, edición y memoria

Cada par de cifras indica el control y la versión nueva, en ese orden. Se dan las medianas de la primera miniatura visible, la cobertura de todas las tarjetas visibles y la escritura de un título durante la carga. El pico es el máximo de memoria privada estimada de los procesos Chromium de la prueba, incluidos ambos paneles cuando se ejecutaron juntos.

| Paneles × diseños · caché | Primera, ms | Visibles, ms | Edición, ms | Pico, MiB |
| --- | ---: | ---: | ---: | ---: |
| 1 × 20 · fría | 1.429,2 → 436,9 | 4.277,2 → 1.686,6 | 3,6 → 3,6 | 1.264 → 1.257 |
| 1 × 20 · caliente | 154,3 → 156,5 | 504,2 → 499,6 | 3,5 → 3,5 | 917 → 927 |
| 1 × 50 · fría | 1.424,9 → 438,3 | 11.335,7 → 4.210,9 | 3,7 → 3,8 | 1.341 → 1.279 |
| 1 × 50 · caliente | 149,5 → 147,9 | 559 → 556,1 | 3,6 → 3,6 | 1.446 → 1.041 |
| 1 × 100 · fría | 1.426,4 → 729,3 | 28.912 → 10.250,6 | 11,1 → 11,2 | 1.321 → 1.326 |
| 1 × 100 · caliente | 147,4 → 147,5 | 27.757,5 → 669,3 | 5,9 → 6,6 | 1.328 → 1.068 |
| 2 × 20 · fría | 1.735,1 → 438,5 | 5.189,7 → 2.528,8 | 5,6 → 14 | 1.958 → 1.960 |
| 2 × 20 · caliente | 153,7 → 153 | 533,2 → 531 | 3,9 → 3,8 | 1.468 → 1.305 |
| 2 × 50 · fría | 1.736,4 → 452,9 | 13.850,9 → 6.535,2 | 41 → 42,3 | 2.029 → 1.996 |
| 2 × 50 · caliente | 152,2 → 151,2 | 595,8 → 592,6 | 8,6 → 7,3 | 1.561 → 1.565 |
| 2 × 100 · fría | 1.722,8 → 905,3 | 30.174,9 → 16.869,3 | 53,9 → 44 | 2.100 → 2.087 |
| 2 × 100 · caliente | 1.744 → 149,3 | 36.336,1 → 1.193,1 | 61,7 → 13,1 | 2.097 → 2.004 |

En la muestra fría de un panel con 20 diseños, la espera de preparación pasó de 494,4 a 47,3 ms y la espera en cola de 2.628,7 a 891,7 ms. Son medianas de las capturas de cada panel y sus intervalos se solapan. En todo el banco se mantuvieron como máximo 4 documentos interactivos por panel.

El [ensayo de desplazamiento y arrastre](../../runtime/canvas-perf.mjs) se ejecutó además con 20, 50 y 100 diseños, tanto idénticos como distintos. En las seis ejecuciones se registró una sola escritura por arrastre y se respetó el límite de cinco documentos interactivos. Esta prueba incluye una espera fija de 700 ms y su tiempo no se mezcla con la tabla.

### Segunda tanda con dos paneles

La primera tanda de 20 diseños en frío registró una edición de título más lenta en la nueva versión, de 5,6 a 14 ms de mediana. Para comprobar esa diferencia repetimos solo este escenario con otros 20 pares y 160 observaciones, incluidas las aperturas en caliente. Los resultados se mantienen separados de las tablas anteriores.

| Condición | Control | Versión nueva | Pares más rápidos |
| --- | ---: | ---: | ---: |
| Vista completa en frío, mediana | 6.056,5 ms | 2.904,8 ms | 20/20 |
| Editar durante la carga en frío, mediana | 7,4 ms | 9,7 ms | 10/20 |
| Vista completa en caliente, mediana | 583,6 ms | 586,8 ms | 8/20 |
| Editar durante la carga en caliente, mediana | 4,2 ms | 4 ms | 12/20 |

La reducción del tiempo de carga en frío fue del 52 %. En esa misma condición, el p95 de edición pasó de 29,4 a 30,7 ms. La rapidez al editar varió entre pares y la mediana aumentó en ambas tandas. El pico máximo registrado en la repetición subió de 1.977 a 2.186 MiB, aunque la mediana de los picos bajó de 1.946 a 1.939,5 MiB. Conviene vigilar la edición bajo carga y medir memoria con bibliotecas de usuario antes de aumentar la concurrencia.

## Sincronización por conversación

Al editar uno de 100 frames sin modificar el catálogo de 100 referencias, la respuesta bajó de 204.226 a **27.005 bytes**, un **86,8 %** menos. Ambos lectores reconstruyeron el estado completo y solo recargaron el identificador modificado.

| Frames | Referencias | Node, ms | AOT, ms | Bytes completos | Bytes con reutilización |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 2,33 / 2,69 | 1,85 / 2,27 | 1.198 | 1.198 |
| 20 | 0 | 3,63 / 4,39 | 2,64 / 2,81 | 6.114 | 6.114 |
| 50 | 0 | 4,96 / 5,72 | 3,74 / 4,13 | 13.914 | 13.914 |
| 100 | 0 | 7,48 / 7,81 | 5,46 / 5,87 | 26.937 | 26.937 |
| 100 | 100 | 9,74 / 11,27 | 6,25 / 6,55 | 204.226 | 27.005 |

Los tiempos muestran mediana y p95 de 20 lecturas MCP en reposo tras tres calentamientos. Los bytes corresponden a la respuesta JSON tras una edición externa, sin el envoltorio del transporte. El panel anuncia si puede reutilizar el catálogo. Los clientes anteriores y los lectores desfasados siguen recibiendo la versión completa. Se mantiene el sondeo para detectar cambios de otros procesos.
