# Repetir las comprobaciones

Trabaja desde la raíz de una copia del proyecto en Windows con Node 24, pnpm 10, Chrome o Edge y el ejecutable de Codex en el PATH. Las pruebas levantan los procesos MCP en directorios temporales. Para correr la aplicación en un equipo de desarrollo consulta [el README](../../README.md#desarrollo-local).

## Contratos y comportamiento

```powershell
pnpm install --frozen-lockfile
npm ci --prefix runtime --ignore-scripts
pnpm run check:arch
pnpm run test:arch
pnpm run build
pnpm test
pnpm run audit:node
pnpm run audit:aot
```

La [integración continua](../../.github/workflows/canvas.yml) compila la variante AOT antes de las pruebas. Varias suites recorren Node y AOT cuando encuentran el ejecutable. La prueba de descubrimiento abre un perfil temporal de Codex. El modo de recuperación usa un servidor de pruebas local.

Las dos [matrices](../../runtime/baselines/) están fijadas en `3bbd6a9`. La comparación valida huella, modo, orden de identificadores, detección y resultado por caso. Ejecutar la matriz con soluciones conocidas no mide la autocorrección. Si se amplía el banco, conservar los originales y evaluar la ampliación aparte. `runtime/engine-cases.test.mjs` construye las ediciones en dos pasos y añade los casos sintéticos con y sin historial. Los documentos de clientes y los paquetes opcionales descargados se mantienen fuera del repositorio.

Para probar lectura y escritura entre versiones, conserva una copia independiente del ejecutable de partida. Este ensayo crea frames, un comentario, una referencia y ajustes temporales, cierra cada proceso y comprueba la reapertura. Desactiva la revisión automática únicamente en esos datos temporales.

```powershell
node runtime/bench/compatibility.mjs --binary 'RUTA_AL_EJECUTABLE_DE_PARTIDA'
```

## Rendimiento del panel

```powershell
node runtime/canvas-perf.mjs --complex 20 50 100
node runtime/canvas-perf.mjs --complex --distinct 20 50 100
node runtime/bench/sync.mjs
node runtime/bench/sync.mjs --aot
```

El ensayo de navegación verifica carga, arrastre, desplazamiento y zoom. Incluye una espera fija. La sincronización compara la lectura local y el transporte MCP después de tres lecturas de calentamiento, con veinte muestras en reposo y una modificación externa. También mide un catálogo de 100 referencias. Compara el estado reconstruido con la respuesta completa y exige la recarga de un único frame.

Para aislar las miniaturas, usa PowerShell 7 y ejecuta estos dos bancos **en secuencia**, sin otras pruebas de navegador activas. Un panel y dos conversaciones simultáneas se miden por separado. Conserva los dos archivos de salida de la misma compilación.

```powershell
$dir = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("rq-bench-" + [guid]::NewGuid()))
node runtime/bench/overview.mjs --pairs=10 --panels=1 --prior-cache 20 50 100 > "$dir/uno.jsonl"
node runtime/bench/overview.mjs --pairs=10 --panels=2 --prior-cache 20 50 100 > "$dir/dos.jsonl"
node runtime/bench/report.mjs "$dir/uno.jsonl" "$dir/dos.jsonl"
node runtime/bench/report.mjs "$dir/uno.jsonl" "$dir/dos.jsonl" --json > "$dir/resumen.json"
```

- El mismo panel de 1280 × 800 muestra documentos sintéticos distintos de 4.315 elementos. El clic en «Centrar canvas» libera la cola. Se mide la primera miniatura visible, la cobertura de las tarjetas visibles y todas las montadas durante tres fotogramas estables. Se mide también una edición de título por panel mientras cargan.
- Cada par alterna el orden de control y candidato. El control usa la espera `networkidle` y 64 entradas. El candidato verifica si el documento estático se estabilizó y usa un máximo de 128 entradas y 8 MiB de cadenas de imagen por espacio. Para aislar solo la espera se puede omitir `--prior-cache` en **ambos** comandos.
- La caché fría empieza sin miniaturas del servidor. La caliente conserva las del mismo escenario y abre un panel nuevo. Los procesos Chromium se mantienen activos. El límite por caché no equivale a un límite de memoria del navegador o de la aplicación.
- Cada combinación reúne diez observaciones. En dos paneles se toma el mayor de sus tiempos, se suman las transferencias y capturas, y se cuenta una sola vez el pico conjunto de memoria privada estimado cada 200 ms en Windows. La distribución incluye mínimo, mediana, p95 por rango superior y máximo. Con diez pares el p95 coincide con el máximo.
- La cola, la creación de contexto, la navegación, la espera, las fuentes, la captura, la transferencia estimada y la presentación se resumen primero por panel. Son mediciones solapadas. No se deben sumar para obtener el tiempo total.
- El informe rechaza datos duplicados, controles mezclados, pares incompletos y más de cinco documentos activos por panel. Los controles de fidelidad de imagen y tipografía se ejecutan en `runtime/thumbnail-fonts.test.mjs`. Los resultados locales no predicen el rendimiento de otras máquinas.

Para la navegación por el código y las sesiones de IA utiliza el [protocolo de lectura](evaluation.md).

### Comprobar de nuevo la latencia de edición

La primera tanda dio una latencia mayor con dos paneles y 20 diseños. Para reproducir la comprobación adicional, conserva la misma compilación y el directorio temporal anterior. Este segundo cálculo se mantiene separado de los diez pares de la tabla principal.

```powershell
node runtime/bench/overview.mjs --pairs=20 --panels=2 --prior-cache 20 > "$dir/replica.jsonl"
node --input-type=module -e '
  import { readFileSync } from "node:fs"
  import { report } from "./runtime/bench/stats.mjs"
  const rows = readFileSync(process.argv[1], "utf8").trim().split(/\r?\n/).map(line => JSON.parse(line))
  console.log(JSON.stringify(report(rows, {pairs: 20, panels: [2], sizes: [20]})))
' "$dir/replica.jsonl" > "$dir/resumen-replica.json"
```
