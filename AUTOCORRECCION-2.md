# Autocorrección de Riquex Canvas · Segunda evaluación

El ejecutable pasó de **29/35 a 30/35** en los mismos defectos, del **82,9 % al 85,7 %**. Se recuperó un caso y se conservaron los 29 aciertos anteriores. La ganancia exacta de un caso entre 35 equivale a **2,86 puntos porcentuales** al redondear.

En las cuatro páginas nuevas pasaron de **2/4 a 4/4** los documentos que terminaron con cero pendientes en los dos tamaños. Las pruebas automáticas miden funcionamiento y presentación. Al revisar las capturas se identificó además un error de rotulación que requirió intervención manual.

[Resultados por caso](AUTOCORRECCION-2.csv) · [Evaluación previa](AUTOCORRECCION.md) · [Encargos anteriores](ENCARGOS.md)

## Qué se midió

Se conservó el ejecutable anterior y se compararon ambos por MCP en almacenes temporales. El cliente solo aplicó una propuesta íntegra del motor. El resultado debía quedar en el mismo frame, con captura, sin incidencias nuevas ni pendientes, estado `checked` y el HTML esperado. Restaurar la versión anterior y perder la edición queda fuera de los aciertos aunque la copia restaurada esté limpia. Las dos versiones recibieron entradas idénticas en cada comparación.

| Prueba | Antes | Después |
| --- | ---: | ---: |
| Defectos detectados en el banco histórico | 35/35 | 35/35 |
| Corregidos por el motor en el primer intento | 29/35 | 30/35 |
| Seis ediciones con una versión sana disponible | 0/6 | 6/6 |
| Seis variantes con información suficiente en un documento nuevo | 0/6 | 6/6 |
| Documentos nuevos verificados en escritorio y móvil | 2/4 | 4/4 |
| Tamaños verificados en esos cuatro documentos | 4/8 | 8/8 |
| Encargos anteriores en dos tamaños | 8/8 | 8/8 |
| Fallos provocados en los encargos anteriores | 8/8 | 8/8 |
| Requisitos, soluciones de referencia y documentos sanos | 63/63 | 63/63 |

Cada fila responde a una pregunta distinta. Los mismos 35 defectos aparecen también en la batería de referencia, que proporciona la solución y añade 12 solicitudes y 16 documentos sanos. Las variantes con contexto son pruebas controladas y se contabilizan aparte. La muestra de cuatro páginas tiene tres encargos de origen y no permite estimar el porcentaje de éxito de cualquier encargo futuro.

## Los seis pendientes del banco original

| Caso | Resultado con la entrada original | Información que permite intervenir |
| --- | --- | --- |
| `type-dynamic` | **Corregido.** La familia local opcional no estaba disponible. El motor conserva la familia si se instala y usa la reserva `serif` ya declarada. Se midieron caracteres en el reproductor y el HTML. | La solución depende de que la familia sea opcional. Una fuente exigida que no se renderiza sigue pendiente. |
| `image` | Pendiente. Los tres bytes de la imagen son inválidos. | Archivo válido en el mismo elemento o la foto original comprobada del mismo frame. |
| `hover-only` | Pendiente. El botón de compra solo cambia al pasar el puntero. | Acción local comprobada o destino inequívoco y declaración de apertura. |
| `clock-only` | Pendiente. El contador cambia por su cuenta. | Destino y efecto de la acción. El verificador exige un cambio atribuible al clic. |
| `script` | Pendiente. No hay una copia identificable de la dependencia. | Código correspondiente o una copia local que coincida con la integridad solicitada. |
| `console` | Pendiente. Una excepción sustituye a toda la inicialización. | Inicialización previa comprobada o un error localizado de orden de ejecución con un único destino válido. |

El motor dejó abiertos los casos que obligaban a inventar una imagen, una operación de compra o el comportamiento de un programa. Una alerta de consola también se comprueba en el reproductor y en el HTML cuando hay código de inicialización.

## Qué cambió al disponer de contexto

En seis copias de las páginas de alquiler y subasta se publicó y comprobó primero una versión sana. Se introdujo una avería junto a un cambio de título legítimo. Para aprobar, el motor debía detectar y reparar la avería sin perder la edición adicional. Se recuperaron la imagen incrustada, dos acciones de apertura de un diálogo, un script identificado por su huella y una asignación de texto. En la sexta prueba se respetó la reserva tipográfica opcional. Las seis ediciones se volvieron a usar en móvil y escritorio, en ambos entornos, con 24/24 recorridos correctos.

Al recuperar una foto grande se transmite el identificador de la propuesta, el destino, el tipo, el tamaño y la huella de la imagen. Los bytes se quedan en el servidor local. El identificador solo vale para el pase y el frame correspondientes. En la foto ensayada se enviaron 312 bytes de propuesta para recuperar 85.703 bytes de imagen. La huella de los bytes recuperados coincidió con la de la versión original. Cada recuperación se propone al revisor y se vuelve a comprobar antes de entregar.

En otras seis páginas de prueba, sin historial, se incluyó información suficiente en la propia entrada. En cinco se aplicó un parche para la foto de `data-src`, la familia opcional, dos botones con destino declarado y un texto escrito antes de existir su nodo. En la sexta se preparó GSAP directamente con la copia del kit que coincidía con la huella solicitada y se verificó su efecto en los dos entornos. Esa sexta página se contabiliza como carga correcta en el primer pase.

## Encargos nuevos

Se congelaron los cuatro documentos antes de compararlos. VíaMotor procede de una aplicación existente, con sus ocho fotografías, CSS y JavaScript integrados en una copia. La prueba de formato monta los controles originales del editor y su fuente local en una página aislada. Alquiler y subasta son dos prototipos de prueba creados a partir del mismo encargo previo sobre vehículos en Venezuela. Los formularios y las ofertas usan datos de muestra.

| Documento | Pendientes antes, escritorio / móvil | Pendientes después | Comprobaciones adicionales |
| --- | ---: | ---: | --- |
| VíaMotor | 22 / 22 | 0 / 0 | Ocho tarjetas, carrusel, selección de favoritos, filtros, orden, ficha, teclado y validación del formulario. |
| Editor flotante | 0 / 0 | 0 / 0 | Texto, color hexadecimal, borde, foco, restablecimiento y confirmación en los componentes reales. |
| Alquiler | 0 / 0 | 0 / 0 | Cinco días y cobertura suman US$ 370. El resumen y la vuelta conservan la selección. |
| Subasta | 4 / 3 | 0 / 0 | Seguimiento, oferta mínima, incrementos, cancelación, historial simulado y altura útil en escritorio. |

En VíaMotor se comprobaron 24 controles en cada entorno por tamaño. El motor identifica un botón reconstruido solo cuando puede asociarlo con un elemento único del mismo contenedor. Las pruebas de filtros alteran un valor con el teclado antes de restablecerlo. Los botones flotantes de favoritos se distinguen de un solapamiento que tape texto. En la subasta se recuperaron 68 píxeles de alto a partir del espaciado, conservando el desplazamiento en pantallas más bajas.

**Persistencia.** El reproductor mantiene el aislamiento. Cuando el navegador deniega el acceso a `localStorage`, los favoritos de estas copias duran la sesión del reproductor. El HTML independiente mantiene sus datos al recargar cuando el navegador permite el almacenamiento. Se comprobaron ambos comportamientos sin enviar formularios ni contactar con servicios externos. VíaMotor muestra un enlace de WhatsApp solo para anuncios con teléfono. Se conservó el comportamiento de la aplicación de origen y se excluyó este enlace externo de las pruebas de clic.

**Revisión humana.** Una foto de SUV Ford figuraba como Volkswagen Atlas en los datos de origen y se reutilizó en alquiler. La etiqueta se corrigió en las copias de entrega. Los resultados automáticos conservan sus archivos de entrada y salida originales. La validación de una imagen comprueba que carga y se ve. La identidad del modelo fotografiado se comprobó visualmente.

## Prueba específica de los controles de restablecimiento

El verificador anterior podía dar por bueno un rótulo «Listo» con filtros todavía activos. También rechazaba acciones válidas si el valor se actualizaba un instante después del clic. Se probaron 13 situaciones con respuesta conocida en los dos ejecutables. El motor tiene que distinguir seis controles válidos de siete que deben seguir pendientes. Se contabiliza una decisión por documento y se exigen las comprobaciones en los dos entornos.

| Resultado sobre las mismas entradas | Antes | Después |
| --- | ---: | ---: |
| Decisiones correctas | 3/13 | 13/13 |
| Aprobaciones indebidas | 5 | 0 |
| Rechazos de controles válidos | 5 | 0 |

Se comprueban selecciones previas, valores implícitos del navegador, un restablecimiento diferido 80 ms y la limpieza incompleta de dos filtros. El motor sigue el mismo campo desde antes del clic. Si se sustituye por otro o no puede determinar qué valor debe recuperar, conserva el aviso. Esta batería dirigida mide la precisión del verificador y se excluye del porcentaje de autocorrección.

## Verificación y reproducción

- La compilación Node y AOT y la comprobación de tipos de los cuatro proyectos pasaron. La compilación avisó del tamaño del paquete del panel y de importaciones dinámicas de dependencias. Se ensayó el ejecutable generado con almacenes aislados.
- Se probaron los mismos archivos HTML en escritorio de 1200 × 780, tableta de 768 × 900 y móvil de 390 × 820. Los cuatro resultados automáticos y las cuatro copias de entrega pasaron 24/24 recorridos por conjunto, incluidos reproductor y HTML independiente. Se comprobó el movimiento reducido en tableta. Cada conjunto de cuatro páginas superó 102 comprobaciones concretas. Las seis ediciones sumaron 96.
- Los **6/6 controles negativos** mantuvieron visible el problema o recuperaron el estado seguro sin aprobar una corrección inválida. Se incluyeron una fuente obligatoria ausente, una imagen de reserva dañada, un destino duplicado, un botón tapado, una huella de script incorrecta y una referencia sin resolver.
- La batería completa terminó con **241/241 pruebas en dos ejecuciones consecutivas**, sin omisiones. Se añadieron una prueba de selectores de JavaScript desconocidos y tres de restablecimiento de controles. En las ejecuciones previas falló de forma intermitente la medición del crecimiento de la miniatura al navegar entre 20 frames. La instrumentación confirmó que aparecía el título correcto y se alcanzaba el tamaño final. Se ralentizó la entrada en el navegador de pruebas y se mantuvieron las comprobaciones de tamaño intermedio, tamaño final e imagen. La velocidad en la aplicación sigue intacta. En otro pase, un control válido de restablecimiento solo se pudo acreditar en uno de los dos entornos. Se reforzó la comprobación de los valores y se dio margen al primer gesto y a los cambios diferidos.
- Los 11 escenarios de integraciones locales terminaron sin errores. La revisión de WOFF2 y Anime.js resolvió 5/5 hallazgos sin introducir otros. Se utilizaron paquetes en caché. La disponibilidad actual de los servidores externos queda fuera de esta prueba.
- Se corrigió una interrupción del análisis al recibir destinos de texto desconocidos. En 2.100 combinaciones sintéticas del analizador de JavaScript se ofrecieron únicamente los dos cambios justificados y no se produjeron excepciones. Esta medición es de análisis estático, independiente de las pruebas en navegador.

Desde la raíz del proyecto compilado, ejecuta `node runtime/engine-audit.mjs --aot --proposals` para reproducir la medición de 35 casos. Omite `--proposals` para la batería de referencia. Se puede comparar con el resultado anterior mediante `--compare` y su ruta JSON. El ejecutable de partida se identifica por su huella SHA-256 y los archivos de resultados incluyen la huella de cada matriz.

El paquete de evidencias incluye los manifiestos de entrada, las páginas verificadas, las versiones con el rótulo revisado, los resultados por caso, las capturas y los scripts de reproducción. Las pruebas usaron almacenes temporales y conservaron los frames y archivos fuente del usuario.
