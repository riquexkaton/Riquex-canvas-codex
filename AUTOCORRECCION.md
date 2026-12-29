# Autocorrección de Riquex Canvas

**29 de 35 defectos resueltos con el parche propuesto por el motor (82,9 %).** El ejecutable anterior resolvió 19 de 35 (54,3 %). Se recuperaron 10 de los 16 casos pendientes y se conservaron los 19 aciertos anteriores. La diferencia es de 28,6 puntos porcentuales.

En cuatro encargos completos quedaron dos páginas verificadas y dos con revisiones pendientes en ambos tamaños. Se redujeron los avisos del editor y se corrigió la carga duplicada de dos librerías en la página histórica. El porcentaje de páginas completas verificadas se mantuvo en el 50 %.

[Comparación por caso](AUTOCORRECCION.csv) · [Medición anterior](AUDITORIA-MOTOR.md)

## Criterio de éxito

Se conservó el ejecutable anterior y se repitieron las pruebas en dos servidores MCP aislados con las mismas entradas. Las sesiones de prueba usaron almacenes temporales y copias de los documentos. Los frames del usuario se conservaron intactos.

En los 35 defectos, el motor debía identificar la categoría esperada y proponer un parche propio. El cliente de prueba solo podía enviar ese parche, sin cambios y sin proporcionar la respuesta de referencia. Para contar un éxito, la revisión posterior debía tener captura, cero hallazgos pendientes y nuevos, resultado `checked` y el HTML esperado en el mismo frame guardado. Se evaluó una sola propuesta por caso. Un resultado incompleto o restaurado no se contó como éxito.

En la extensión el agente debe revisar la propuesta antes de aplicarla. Las revisiones de solo lectura conservan el original. Las propuestas con varios cambios se protegen como una unidad si la comprobación posterior encuentra un problema nuevo o no acredita una mejora.

| Prueba | Versión de partida | Versión nueva |
| --- | ---: | ---: |
| Detección de los defectos del banco de pruebas | 35/35 | 35/35 |
| Autocorrección con una propuesta local | 19/35 | 29/35 |
| Registro de requisitos de creación | 12/12 | 12/12 |
| Detección y cierre con solución de referencia | 35/35 | 35/35 |
| Páginas sanas sin avisos | 16/16 | 16/16 |
| Entregas completas verificadas en ambos tamaños | 2/4 | 2/4 |
| Pruebas adicionales con fallos introducidos en páginas completas | 4/8 | 8/8 |

Los 35 defectos se reutilizan en dos modalidades. Los resultados con solución de referencia se cuentan aparte. La batería de 63 casos con referencia sigue en 63/63, sin regresiones.

## Los 16 casos pendientes

| Caso | Resultado y criterio |
| --- | --- |
| `contrast-opacity` | Corregido. Se comprobó que el color original supera el umbral al restaurar la opacidad del único elemento responsable. |
| `invisible` | Corregido. Se restauró una sección estática sin animación ni controlador. |
| `invisible-parent` | Corregido. Se modificó el contenedor responsable sin tocar otros elementos ni serializar el documento. |
| `seccion-oculta-tarifas-movil` | Corregido. Se localizó la regla de anchura que oculta la única sección de precios y se mantuvo su punto de corte. |
| `dead` | Corregido. El encargo especificaba el panel a revelar. Se conectó el botón con ese panel existente. |
| `click-opacity` | Corregido. Se conservó el manejador de apertura y se eliminó la transparencia del panel abierto. |
| `dialog-opacity` | Corregido. El diálogo recuperó su visibilidad y se verificaron apertura y cierre. |
| `interaccion-detalle-factura` | Corregido. El manejador dedicado anunciaba la apertura mientras ocultaba el contenido. Se sincronizó su estado. |
| `reduced-motion` | Corregido. Se recuperó la visibilidad del objetivo al reducir el movimiento sin reactivar la animación. |
| `gsap` | Corregido. Con GSAP solicitado e inactivo en Player y HTML y un objetivo explícito, se propuso una entrada breve de 20 px que respeta el movimiento reducido. |
| `image` | Pendiente. Los bytes de la imagen son inválidos y falta una fuente recuperable. |
| `type-dynamic` | Pendiente. JavaScript solicita una familia que no está disponible. Se mantiene visible la sustitución detectada. |
| `hover-only` | Pendiente. El botón de compra solo reacciona al puntero y carece de una acción o destino declarado. |
| `clock-only` | Pendiente. Cambia un contador ajeno al botón de compra. Falta definir la acción. |
| `script` | Pendiente. La URL de prueba no proporciona el script y se desconoce la función requerida. |
| `console` | Pendiente. El programa lanza una excepción y el caso no especifica cómo debería continuar. |

Para estos últimos seis casos, sustituir la imagen, eliminar una familia de fuente, simular una compra o silenciar una excepción haría desaparecer la señal sin acreditar el resultado que espera el usuario.

## Encargos reales

Se usaron una copia del HTML histórico de Global’s y tres primeras versiones nuevas generadas independientemente a partir de los requisitos textuales de encargos anteriores. Los prototipos nuevos se generaron una sola vez sin consultar el motor ni sus pruebas. Las referencias visuales históricas no se reprodujeron. Se evaluaron los mismos documentos con ambos ejecutables en escritorio (1200 × 780) y móvil (390 × 820), con revisión visual adaptable que incluyó tableta (768 × 900). Las ocho ejecuciones corresponden a cuatro páginas.

| Encargo | Avisos en escritorio, antes → ahora | Avisos en móvil, antes → ahora | Resultado observado |
| --- | ---: | ---: | --- |
| Materiales de construcción | 0 → 0 | 0 → 0 | Verificado. Manrope 800, catálogo y ocho enlaces de WhatsApp sin destinatario real. No se enviaron mensajes. |
| Editor de componentes | 10 → 2 | 10 → 2 | Incompleto. Las comprobaciones técnicas positivas subieron de 12 a 22 por tamaño. Queda el botón de muestra sin acción observable en Player y HTML. |
| Página sencilla con temporizador | 0 → 0 | 0 → 0 | Verificada. Se comprobó el inicio y la detención del temporizador. |
| Global’s, HTML histórico | 33 → 31 | 32 → 30 | Incompleto. Se eliminó la carga duplicada de GSAP y ScrollTrigger. Persisten el conflicto de Lenis, recursos externos inaccesibles y comprobaciones parciales. |

Los avisos incluyen repeticiones por entorno y pueden cambiar con la disponibilidad de recursos o la duración de las animaciones. No representan defectos únicos. En las ocho ejecuciones originales, cuatro estaban limpias de entrada y cuatro tuvieron cobertura incompleta. Ninguna recibió un parche de documento. La mejora observada en estas páginas procede de la preparación de dependencias y de la verificación. Esta muestra no permite estimar el porcentaje de autocorrección de todos los futuros encargos.

En el editor se comprobó que el menú de familia podía tapar al de peso. La prueba ahora cierra un menú de una acción anterior cuando intercepta el siguiente control independiente. Las paletas se validan por la aparición real de las opciones. Para comprobar el restablecimiento se modifica primero una barra de rango en la copia de prueba. El muestreo automático admite seis controles y dos formularios. Una verificación independiente en Chromium confirmó la selección de Manrope, el cambio de color y el restablecimiento en ambos tamaños. También se revisaron visualmente las ocho capturas iniciales.

En el diseño histórico se encontraron distribuciones de GSAP y ScrollTrigger idénticas a las locales. El motor conserva una copia al preparar la vista y la exportación. El documento original mantiene su contenido. Lenis 1.3.11 difiere del kit 1.3.17 y la comprobación informa del conflicto. La prueba se hizo sin acceso a las imágenes externas de la página.

### Fallos controlados sobre páginas completas

Se hicieron ocho copias de los dos encargos que estaban limpios. A cada copia se añadió un único fallo de CSS. Para puntuar se exigió detectar su categoría, aplicar el parche propio y terminar sin hallazgos, igual que en el banco principal.

| Encargo | Aciertos que se conservaron | Aciertos nuevos | Resultado |
| --- | --- | --- | ---: |
| Materiales | Familia errónea y desborde móvil del pie | Catálogo invisible y opacidad del título | 2/4 → 4/4 |
| Temporizador | Contraste del botón y texto recortado | Título invisible y visibilidad con movimiento reducido | 2/4 → 4/4 |

Estos ocho casos adicionales prueban la reparación en composiciones completas. Los errores se introdujeron deliberadamente y no se suman a los resultados naturales ni a los 35 casos históricos.

## Validación y reproducción

- Compilación y tipos con `pnpm run build`. Las 205 pruebas de `pnpm test` pasaron.
- Las 11 pruebas con fuentes y paquetes locales de `runtime/benchmark.mjs --fonts` terminaron sin avisos. El ejercicio separado de Anime.js y fuentes resolvió cinco hallazgos sin introducir otros.
- La matriz histórica y los dos bancos con encargos se comparan mediante una huella de los datos de entrada. Las páginas y capturas de los encargos se guardaron en la carpeta local de validación, fuera del repositorio.

Para comparar otra versión con una copia anterior guardada en `$dir\base.exe`, define `$dir` en PowerShell con la carpeta de validación.

```powershell
node runtime/engine-audit.mjs --binary "$dir/base.exe" --proposals --out "$dir/antes35.json"
node runtime/engine-audit.mjs --aot --proposals --compare "$dir/antes35.json" --out "$dir/final35.json"
node runtime/engine-audit.mjs --aot --out "$dir/referencia.json"
node runtime/engine-audit.mjs --aot --briefs "$dir/briefs.json" --compare "$dir/briefs-before.json" --out "$dir/briefs-final.json"
node runtime/engine-audit.mjs --aot --briefs "$dir/stress.json" --compare "$dir/stress-before.json" --out "$dir/stress-final.json"
```

Para evaluar otras páginas, el archivo de encargos es una lista JSON. Cada elemento admite `id`, `file` relativo al archivo de encargos, `viewport` y `requirements` locales. El campo opcional `category` define la categoría esperada al introducir un fallo controlado. Usa documentos de prueba de confianza. Se ejecuta su JavaScript en Chromium.

| SHA-256 | Huella |
| --- | --- |
| Ejecutable inicial | `933C80E3ECB70F09A0A4F2DACD747793787435DACC247ECA54AF4C7C24BD5A63` |
| Ejecutable final | `9DCF9D8E5BBBD948F2C202C6E63B25553FD198CE0CFFB0D0CA744E64604C5553` |
| Banco histórico | `39c669f4a8ec76abfc04a92ceb680ad9167800905ad3a5f0ece0b47d59ed636c` |
| Encargos completos | `1ba924351a8547f40550dc6b76b051b2fff8cb7d351f6b9913c37cb7b7f25e00` |
| Fallos sobre páginas completas | `bebaa7caddb1f31dd8a93435982375cf24dd3e951d0c9370d54ec093778f5fff` |
