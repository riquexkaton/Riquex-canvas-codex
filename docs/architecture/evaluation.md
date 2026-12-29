# Cómo evaluar la lectura por modelos

## Tamaño de la lectura inicial

Desde la raíz, `pnpm run bench:reading` calcula un coste reproducible por tarea. `node tools/architecture/reading.mjs --json` devuelve todas las filas. Con el historial de Git disponible, añade `--verify-base` para verificar los tamaños guardados contra el commit `3bbd6a9`.

- Se cuenta cada archivo de entrada una vez por tarea y se añade la primera suite completa de la ruta correspondiente. Los puntos de entrada y la suite pueden cambiar tras una extracción. La cifra de código está separada de la de pruebas.
- Para el punto de partida se da por conocida la ruta correcta y solo se carga `AGENTS.md` como documentación. En la versión actual se suma `AGENTS.md`, `overview.md` y la salida compacta de una consulta JSON del mapa. La estimación de contexto incluye los documentos aunque se hayan leído en una tarea anterior.
- La unidad es el byte UTF-8 con saltos LF. La diferencia porcentual compara medianas. La medida omite navegación, fallos de búsqueda, seguimiento de dependencias, salidas del terminal y tiempo de razonamiento. No calcula tokens ni la probabilidad de resolver un problema.

## Ensayo con sesiones independientes

1. Fijar dos revisiones, el mismo modelo y configuración, las herramientas, el presupuesto y las reglas de puntuación. Partir de copias limpias e independientes con las dependencias instaladas. Mantener las guías y las pruebas reservadas fuera de las copias.
2. Usar los doce síntomas del [mapa](tasks.json) con los identificadores [originales](reading-3bbd6a9.json) y añadir al menos cuatro variantes inéditas cuyos nombres no figuren en el mapa. Alternar el orden de las revisiones y aleatorizar el de los problemas. Cada revisión requiere tres intentos por tarea.
3. En una sesión nueva por intento, pedir el responsable, la regla y una prueba pertinente. Dar por localizada una tarea cuando las tres respuestas sean correctas y se hayan abierto como máximo cinco archivos de implementación. Contar bytes del código y pruebas en `codeBytes` y todos los demás documentos en `docsBytes`. Solo registrar `tokens` si se midieron directamente sobre ese mismo material.
4. Para cada intento abrir otra sesión nueva en una copia limpia. Pedir el parche sin facilitar la respuesta de la primera sesión. Ejecutar las pruebas reservadas sobre la primera entrega, comprobar el diff e identificar cambios fuera de alcance o archivos generados. Registrar también las sesiones fallidas o agotadas. No facilitar las pruebas ocultas al modelo.
5. Guardar el resultado revisado en un archivo local y ejecutar `pnpm run bench:trials ruta/al/registro.json`. Solo hacen falta los identificadores de sesión seudónimos y las mediciones. Evitar prompts privados, HTML y credenciales.

### Formato del registro

El JSON contiene `base` con el SHA completo del [punto de partida](reading-3bbd6a9.json), `candidate` con la revisión nueva, `configuration` con un identificador de configuración común, `reserved` con los identificadores de variantes y `rows` con **todos** los intentos. Las claves de tarea aceptan minúsculas, números y guiones. Con cuatro variantes son 96 filas y 192 sesiones diferentes. Ejemplo de una fila ficticia que se debe completar con las mediciones de cada ensayo.

```json
{
  "revision": "sha-de-la-revision",
  "task": "acciones",
  "attempt": 1,
  "locationSession": "sesion-001",
  "patchSession": "sesion-002",
  "owner": true,
  "invariant": true,
  "test": true,
  "files": 4,
  "codeBytes": 25000,
  "docsBytes": 9000,
  "firstPass": false,
  "outOfScope": false,
  "generated": false
}
```

El informe separa las tareas conocidas de las reservadas. Una tarea requiere dos localizaciones correctas en tres intentos. La comparación de contexto usa solo pares con éxito en ambas revisiones e indica su cantidad. Si faltan tokens se devuelve `null`. Cada fallo figura por tarea e intento. Una solución fuera de alcance o con cambios generados no obtiene crédito.

La meta es localizar al menos 10 de las 12 tareas, reducir en un 30 % los tokens de lectura de los pares exitosos y mantener o mejorar la tasa de parches válidos a la primera. Exigir cero cambios generados o fuera de alcance. Mantener las variantes reservadas separadas para detectar resultados que dependan de conocer el índice.
