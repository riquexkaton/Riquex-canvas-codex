# Auditoría del motor de Riquex Canvas

**En estas pruebas el motor propuso y validó una corrección local para 19 de 35 defectos (54,3 %).** Para los 16 restantes detectó el problema y lo dejó pendiente. El banco de pruebas también comprobó por separado que el circuito completo acepta una solución conocida en los 35 casos.

## Comparación con el ejecutable anterior

Se usaron los mismos 63 casos, un servidor MCP local por ejecución y un espacio temporal independiente por caso. Los 35 defectos se repitieron en una segunda modalidad que solo permite usar propuestas del motor. Son los mismos defectos y no se suman dos veces.

| Indicador | Antes | Final | Diferencia |
| --- | ---: | ---: | ---: |
| Requisitos, tamaño de pantalla e interactividad registrados correctamente | 6/12 (50 %) | 12/12 (100 %) | +50 puntos |
| Defectos identificados en la categoría esperada | 19/35 (54,3 %) | 35/35 (100 %) | +45,7 puntos |
| Detección, parche de referencia, nueva revisión y guardado comprobado | 19/35 (54,3 %) | 35/35 (100 %) | +45,7 puntos |
| Páginas sanas sin alertas | 9/16 (56,3 %) | 16/16 (100 %) | +43,8 puntos |
| Defectos resueltos solo con la propuesta local | 0/35 (0 %) | 19/35 (54,3 %) | +54,3 puntos |

La prueba con referencia pasó de **34/63 a 63/63** con 29 mejoras y cero regresiones en la matriz. Incluye 12 encargos, 35 defectos y 16 controles. La versión anterior carecía de propuestas locales. El cero mide esa función concreta. Codex ya podía redactar parches por su cuenta.

## Qué se comprobó

- **Generación.** Se registró cada encargo mediante el flujo de creación del panel. Se leyó el contexto de la reserva, se compararon los requisitos con los esperados y se canceló. Incluye peticiones con exclusiones, fuentes compuestas, paquetes y diseño adaptable.
- **Verificación.** Cada página defectuosa debía producir el hallazgo esperado. En integraciones se comprobó también la señal prevista, como la familia de fuente o el control. Las páginas sanas debían terminar sin avisos y conservar el HTML.
- **Solución de referencia.** Solo con un diagnóstico correcto se entregó al motor el cambio conocido del caso. Se exigieron evidencia de captura, revisión completa, cero hallazgos pendientes o nuevos, estado `checked` y lectura del HTML esperado en el mismo frame una vez publicado.
- **Propuesta local.** En una ejecución nueva, el cliente de prueba aplicó exclusivamente `suggestedPatch.patches` sin proporcionar el arreglo de referencia. Una propuesta ausente, ineficaz, revertida o pendiente no cuenta como éxito. En uso normal, el agente decide si el cambio encaja con el encargo antes de solicitar el parche.
- **Alcance.** Esta medición es del motor local. Las páginas se prepararon para reproducir fallos. No se invocó un modelo generativo ni se evaluó la estética de páginas producidas a partir de encargos reales. Para medir esa tasa harían falta encargos nuevos, varias generaciones y una evaluación independiente de los resultados.

Se prepararon 51 casos iniciales y 12 páginas adicionales diseñadas por separado. Antes de ajustar el detector para móvil se detectaron 7 de los 8 defectos adicionales y se aceptaron las 4 páginas sanas. El caso omitido fue una sección de tarifas que desaparecía solo en móvil. Después se usó también para corregir el motor. Por ello la matriz final sirve como prueba de regresión.

## Resultados por tipo de defecto

| Tipo | Detectados antes | Detectados al final | Corregidos con propuesta local |
| --- | ---: | ---: | ---: |
| Contraste | 4/8 | 8/8 | 7/8 |
| Recortes de texto | 2/3 | 3/3 | 3/3 |
| Desborde horizontal | 3/3 | 3/3 | 3/3 |
| Secciones invisibles | 1/3 | 3/3 | 0/3 |
| Imágenes rotas | 1/1 | 1/1 | 0/1 |
| Fuentes, interacciones, movimiento e integraciones | 7/16 | 16/16 | 6/16 |
| Errores de ejecución | 1/1 | 1/1 | 0/1 |

[Ver las 63 filas de la comparación](AUDITORIA-MOTOR.csv)

## Cambios y límites

- El análisis del encargo respeta exclusiones explícitas como «sin GSAP ni Lenis» y conserva las peticiones positivas posteriores. Es un conjunto de reglas que cubre construcciones concretas.
- La revisión tipográfica contrasta familia, peso, estilo y glifos usados en Player y HTML portátil. Examina coincidencias repetidas, fragmentos y cambios por JavaScript. El muestreo de glifos está limitado a seis elementos por grupo y 96 por documento.
- El análisis visual mide texto anidado, transparencia, recortes heredados y líneas totalmente ocultas. Respeta elipsis, límites de líneas y variantes intencionadas. En varias vistas compara hasta 80 secciones con identificador, encabezado y contenido sustancial. Si una desaparece sin alternativa reconocible, avisa sin imponer que se muestre.
- Las pruebas de controles separan los efectos del clic de la actividad de fondo y del paso del puntero. Comprueban apertura y cierre, opacidad, destinos y visibilidad con movimiento reducido. Las pruebas funcionales se hacen al tamaño del frame y la revisión visual se repite en los tamaños del modo elegido.
- Las propuestas son ajustes locales de CSS. Se vuelven a evaluar y se protege el pase anterior si no hay mejora comprobable o aparece un problema nuevo. Esta protección específica cubre la sugerencia enviada sola y sin modificar, mientras se mantengan los requisitos. También se comprobó que un cambio posterior irrelevante no borra esa protección.
- En una primera prueba de los 35 defectos funcionaron 17 de 19 propuestas. Las otras dos se revirtieron porque el estilo original de una clase tenía más prioridad que el selector sugerido. Se corrigió la selección y se repitió la prueba completa.
- Los 16 casos sin propuesta incluyen opacidad de grupo, secciones ocultas, imágenes rotas, fuente dinámica sin recurso identificable, botones, movimiento y scripts. Exigen decidir el comportamiento o el recurso correcto. Un estado `pending` o `incomplete` mantiene esa necesidad visible.

## Verificación complementaria

- Compilación y comprobación de tipos mediante `pnpm run build`. Suite de regresión mediante `pnpm test` con **181/181** pruebas superadas.
- Las 11 pruebas de `runtime/benchmark.mjs --fonts` terminaron sin hallazgos con paquetes locales de prueba. Incluyeron Inter Tight variable, Roboto Mono, GSAP, Lenis, Swiper, Anime.js, Matter.js, Three.js, Lottie y Chart.js. El ejercicio adicional con fuentes y Anime.js resolvió cinco hallazgos sin introducir otros en dos pases con soluciones conocidas.
- Se usaron datos aislados. No se modificaron diseños del usuario. La nueva versión del servidor necesita reiniciar el complemento para sustituir un proceso que ya estuviera abierto.

## Cómo repetir la comparación

Desde la raíz del proyecto, conserva el ejecutable de partida antes de compilar. En PowerShell puedes usar una carpeta de prueba nueva.

```powershell
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
Copy-Item runtime/dist/riquex-canvas.exe "$dir/antes.exe"
node runtime/engine-audit.mjs --binary "$dir/antes.exe" --out "$dir/antes.json"
node runtime/engine-audit.mjs --binary "$dir/antes.exe" --proposals --out "$dir/local-antes.json"
pnpm run build
pnpm test
node runtime/engine-audit.mjs --aot --compare "$dir/antes.json" --out "$dir/final.json"
node runtime/engine-audit.mjs --aot --proposals --compare "$dir/local-antes.json" --out "$dir/local-final.json"
```

La comparación exige el mismo modo, los mismos identificadores y la misma huella de las entradas. Un error de ejecución o la pérdida de un caso que antes pasaba devuelve un código de error. Para reproducir la línea de partida histórica se necesita el ejecutable anterior. Copiar la versión ya actualizada establece una nueva línea de partida para cambios futuros.

| Huella SHA-256 | Valor |
| --- | --- |
| Matriz de encargos y páginas | `39c669f4a8ec76abfc04a92ceb680ad9167800905ad3a5f0ece0b47d59ed636c` |
| Ejecutable anterior | `1B5F5FEEA7EC858953E8662C7EF0100DFDC87B3E18A46B59CA38860029154F45` |
| Ejecutable final | `933C80E3ECB70F09A0A4F2DACD747793787435DACC247ECA54AF4C7C24BD5A63` |
