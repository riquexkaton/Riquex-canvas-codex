# Encargos completos en Riquex Canvas

**Los cuatro encargos corregidos pasaron en escritorio y móvil.** El punto de partida fue 2/4 (50 %). Con los documentos originales, el cambio de motor elevó el resultado a 3/4 (75 %). Al corregir las páginas y hacer que Global’s funcionara sin red se llegó a 4/4 (100 %). Son 50 puntos porcentuales de mejora en este conjunto de cuatro páginas.

[Resultados por caso y tamaño](ENCARGOS.csv) · [Evaluación previa de autocorrección](AUTOCORRECCION.md)

## Comparación de los ejecutables

| Entradas | Motor anterior | Motor nuevo | Repetición del nuevo |
|---|---:|---:|---:|
| Cuatro documentos originales | 2/4 | 3/4 | 3/4 |
| Cuatro documentos con las correcciones de esta entrega | 2/4 | 4/4 | 4/4 |
| Ejecuciones por tamaño de los documentos corregidos | 4/8 | 8/8 | 8/8 |

Para cada fila se usaron los mismos bytes, requisitos y tamaños con ambos ejecutables. El conjunto original incluye el HTML histórico de Global’s y tres prototipos preparados a partir de encargos anteriores. El tamaño de la muestra limita la extrapolación a futuros encargos.

Un encargo cuenta si pasa **todos** los tamaños declarados. Cada ejecución requiere captura, cierre de la revisión con calidad `checked`, ningún pendiente, comprobación completa y el HTML esperado guardado en el mismo frame. Los ensayos se ejecutaron en servidores MCP y almacenes de prueba aislados. La revisión visual adaptable incluye tableta a 768 × 900. Las interacciones se comprueban en el tamaño de cada frame.

| Documento entregado | Pruebas verificadas en 1200 × 780 | Pruebas verificadas en 390 × 820 | Pendientes finales |
|---|---:|---:|---:|
| Materiales | 8 | 6 | 0 |
| Editor de botones | 24 | 24 | 0 |
| Temporizador | 6 | 6 | 0 |
| Global’s | 36 | 38 | 0 |

Las ocho ejecuciones de los archivos corregidos terminaron limpias desde la primera inspección. Las reparaciones de los documentos se hicieron durante esta auditoría. El motor no generó un parche durante esas ocho ejecuciones.

## Qué fallaba

### Editor de botones

La muestra del botón era el resultado de editar un componente. El verificador buscaba una respuesta al clic y dejaba dos avisos por tamaño. Ahora exige que la vista previa esté identificada, que se pueda cambiar el texto y una propiedad visual y que ambos valores se recuperen. Las interacciones solicitadas explícitamente siguen teniendo que alcanzar su destino.

Al probar textos largos con fuente de 40 px y relleno de 30 px, la vista previa fija cubría los campos en móvil. Ahora se desplaza con la página cuando ocupa más del 40 % de la altura. Se mantienen accesibles los desplegables y el diálogo de copia manual. Chromium confirmó los glifos de Inter y de Manrope en la muestra. La prueba de copia usó un portapapeles simulado y comprobó también la alternativa cuando se deniega el acceso.

### Global’s

- La página incorporaba Lenis 1.3.11 y el kit podía cargar además 1.3.17. Se cotejó la distribución completa con el paquete oficial. El motor conserva la versión incluida cuando coincide su huella y mantiene las comprobaciones de conflicto.
- Se integraron las 18 imágenes originales que dependían de red, incluidos los logos y las fotos que solo aparecen después de interactuar. No se habilitaron descargas automáticas de direcciones incluidas en los frames.
- La entrada animada apartaba temporalmente los controles de la portada. Se mantuvieron accesibles y se ajustó la espera de las animaciones breves en la revisión. El desplazamiento a socios usa la posición de la sección antes de las transformaciones y la altura real de la cabecera.
- La banda de texto se puede recorrer con las flechas, Inicio y Fin. El menú declara su estado y se cierra con Escape. Al volver a la primera diapositiva se recuperan la foto y la descripción iniciales.

El HTML histórico sin corregir sigue generando avisos por las imágenes que no cargan sin conexión y por el recorte de la banda. Las dos ejecuciones con ese archivo se mantienen como pendientes.

## Cobertura y límites

El muestreo automático aumentó de 6 a 16 controles, además de dos formularios. Los controles que exceden el límite se declaran sin verificar. El motor prueba la vuelta a una opción seleccionada, observa cambios en la sección del botón y exige recorrido tras un desplazamiento de Lenis. Examina hasta 32 imágenes de la sección durante el clic. Una foto rota puede invalidar la acción aunque cambie el contador. El resumen muestra causas diferentes entre sus ocho entradas y conserva la lista completa para puntuar.

El guion adicional de Chromium cubrió 320 × 640, 360 × 740, 390 × 820, 768 × 900, 1200 × 780 y 1366 × 768 sin solicitudes externas. El editor pasó 138/138 comprobaciones. Global’s pasó 204/204 con movimiento normal y 204/204 con movimiento reducido. El archivo autónomo de Global’s también pasó las 204 comprobaciones de movimiento normal. Son pasos de uso de las mismas páginas en un navegador de escritorio con distintos tamaños de vista.

También se introdujeron ocho fallos en copias de estas dos páginas y se repitieron en escritorio y móvil. **Los 16 casos quedaron señalados en Player y HTML.** En el editor se desconectaron el texto, la forma, el restablecimiento y el selector de peso. En Global’s se rompieron una foto dinámica, la última flecha de la historia, la vuelta al español y el desplazamiento a socios. Para contar una detección se exigieron una captura y un hallazgo en el control afectado en ambos formatos. Estos ensayos miden detección y se cuentan aparte de las entregas y las reparaciones.

| Comprobación de regresión | Resultado |
|---|---:|
| Pruebas del proyecto | 212/212 |
| Registro de requisitos, soluciones de referencia y controles sanos | 63/63 |
| Defectos detectados | 35/35 |
| Defectos corregidos con una propuesta del motor | 29/35 (82,9 %) |
| Reparaciones de la prueba histórica de Materiales y Temporizador | 8/8 |
| Detecciones en las copias del editor y Global’s con fallos introducidos | 16/16 |
| Integraciones con librerías y fuentes | 11/11 |

La autocorrección histórica se mantiene en 29/35. Los seis casos pendientes están documentados en la [evaluación anterior](AUTOCORRECCION.md). La compilación y las comprobaciones de tipos terminaron correctamente. El empaquetador emitió advertencias de tamaño, imports dinámicos y módulos opcionales. Se probó el ejecutable compilado en los casos de esta auditoría.

## Reproducción

El paquete de evidencia incluye las carpetas `originales`, `corregidos`, `resultados` y `capturas`. Los dos HTML de la raíz del paquete están listos para abrir. Para repetir los ensayos, desde la raíz del proyecto compilado, asigna a `$entrega` la ruta de la carpeta descomprimida y ejecuta en PowerShell lo siguiente.

```powershell
node runtime/engine-audit.mjs --aot --briefs "$entrega/originales/briefs.json" --compare "$entrega/resultados/originales-antes.json"
node runtime/engine-audit.mjs --aot --briefs "$entrega/corregidos/briefs.json" --compare "$entrega/resultados/paginas-antes.json"
node "$entrega/pruebas-uso.mjs"
node "$entrega/pruebas-fallos.mjs"
```

La comparación exige la misma matriz y los mismos identificadores de prueba. El campo `summary.brief.documents` resume los encargos por archivo. Una selección de tamaños incompleta se marca en `partialSelection`. La salida del motor distingue verificación, propuesta y aplicación. Los archivos JSON guardan los resultados anteriores para comparar sin distribuir el ejecutable antiguo.
