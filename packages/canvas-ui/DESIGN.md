---
name: "Riquex Canvas para Codex"
description: "Caelestia Shell en el panel de Codex"
colors:
  shell: "oklch(0.185 0.023184 290)"
  canvas: "oklch(0.152 0.019872 290)"
  surface: "oklch(0.228 0.028152 290)"
  surface-high: "oklch(0.278 0.034776 290)"
  surface-highest: "oklch(0.335 0.039744 290)"
  outline: "oklch(0.86 0.04554 290 / 0.12)"
  outline-strong: "oklch(0.86 0.05382 290 / 0.26)"
  ink: "oklch(0.935 0.018216 290)"
  ink-2: "oklch(0.735 0.028152 290)"
  ink-3: "oklch(0.71 0.02484 290)"
  primary: "oklch(0.875 0.09522 290)"
  primary-strong: "oklch(0.96 0.026496 290)"
  on-primary: "oklch(0.195 0.04554 290)"
  secondary-container: "oklch(0.355 0.05382 290)"
  on-secondary: "oklch(0.925 0.03726 290)"
  mint: "oklch(0.86 0.115 156)"
  amber: "oklch(0.86 0.125 86)"
  coral: "oklch(0.74 0.145 24)"
  sky: "oklch(0.84 0.105 240)"
typography:
  heading: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"18px","fontWeight":600}
  title: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"14px","fontWeight":500}
  button: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"12px","fontWeight":500}
  field: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"12.5px","fontWeight":400}
  select: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"11.5px","fontWeight":500}
  compact: {"fontFamily":"Google Sans Flex, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif","fontSize":"10.5px","fontWeight":500}
  code: {"fontFamily":"Google Sans Code, ui-monospace, SFMono-Regular, Menlo, monospace","fontSize":"12px","fontWeight":400}
rounded:
  full: "9999px"
  item: "12px"
  input: "16px"
  menu: "22px"
  modal: "28px"
  context: "30px"
spacing:
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "1.5": "6px"
  "2.5": "10px"
  "3.5": "14px"
components:
  confirm: {"backgroundColor":"{colors.primary}","textColor":"{colors.on-primary}","rounded":"{rounded.full}","padding":"8px 16px","typography":"{typography.button}"}
  cancel: {"backgroundColor":"{colors.surface-high}","textColor":"{colors.ink}","rounded":"{rounded.full}","padding":"8px 16px","typography":"{typography.button}"}
  field: {"backgroundColor":"{colors.surface}","textColor":"{colors.ink}","rounded":"{rounded.input}","padding":"10px 14px","typography":"{typography.field}"}
  select: {"backgroundColor":"{colors.shell}","textColor":"{colors.ink}","rounded":"{rounded.full}","padding":"0 14px","typography":"{typography.select}","height":"36px"}
  select-open: {"backgroundColor":"{colors.secondary-container}","textColor":"{colors.on-secondary}","rounded":"{rounded.full}","padding":"0 10px","typography":"{typography.compact}","height":"28px"}
  attachment: {"backgroundColor":"{colors.surface}","textColor":"{colors.ink}","rounded":"{rounded.full}","padding":"0 4px 0 8px","typography":"{typography.compact}","height":"24px"}
---

# Design System: Riquex Canvas para Codex

## Overview

**Creative North Star: "Caelestia Shell"**

El lienzo ocupa el plano más oscuro. A su alrededor, barras y paneles compactos dejan espacio para comparar prototipos. El tono de cada superficie permite distinguir qué se puede tocar, qué está seleccionado y qué queda en segundo plano.

La extensión toma el matiz elegido por la persona y lo reparte entre superficies, texto y controles. Los prototipos conservan sus propios colores. La referencia [Riquex Caelestia](CAELESTIA.md) orienta los componentes nuevos y este documento registra también las excepciones que ya existen.

**Key Characteristics:**

- Superficies oscuras con separación tonal.
- Controles compactos con esquinas continuas.
- Movimiento breve que conserva la posición del elemento activo.

## Colors

El tema de partida combina un violeta claro con grises oscuros del mismo matiz. Los valores de cabecera representan el estado inicial de [index.css](src/index.css) con matiz 290 y croma 0.0828. En código, usa la variable `--cs-` seguida de la clave del color. [color.ts](src/lib/color.ts) normaliza el matiz y convierte la intensidad de 0 a 100 en un croma de 0 a 0.115. Las rampas del panel son muestras ilustrativas.

### Primary

**Acento** (`primary`) identifica la confirmación principal. Coloca `on-primary` encima. Reserva `primary-strong` para realces claros.

### Secondary

**Selección** (`secondary-container` con `on-secondary`) mantiene visible una opción elegida incluso cuando el puntero se mueve a otra fila.

### Tertiary

**Coral** señala peligro o eliminación, **ámbar** advierte y **menta** confirma una operación técnica. **Cielo** es un acento adicional disponible. Estos cuatro tonos conservan su matiz.

### Neutral

**Lienzo**, **marco** y **superficie** ordenan los planos de trabajo. El texto principal usa `ink`, los iconos y textos secundarios usan `ink-2`. Comprueba `ink-3` sobre el fondo real antes de usarlo para información necesaria. Los contornos tenue y fuerte sirven para detalles puntuales.

**The Accent Rule.** Cambia el matiz en Ajustes. La selección debe seguir el tema y una acción destructiva debe conservar el coral.

## Typography

Google Sans Flex y Google Sans Code se cargan desde [las fuentes locales](src/fonts/fonts.css). El cuerpo y los portales comparten un espaciado de letras de −0.01 em. La escala responde a la función de cada texto.

- **Ajustes.** El encabezado de sección usa la jerarquía más alta. Las categorías laterales usan 13 px y peso 600.
- **Diálogos.** El título actual tiene peso 500. Caelestia propone 600 para títulos nuevos. Mantén la coherencia entre diálogos del mismo flujo.
- **Controles.** La etiqueta compacta ahorra espacio en la barra inferior. Los campos de edición tienen un tamaño algo mayor que los botones. Reserva la monoespaciada para datos técnicos.

## Layout

El panel ocupa toda el área disponible. Cada [artboard](src/features/canvas/ArtboardNode.tsx) distribuye la pestaña y el contenido en una columna con una fila superior de 30 px y otra flexible. El marco estrecho redondea las esquinas superiores a 32 px.

La [barra inferior](src/features/prompt/BottomPromptBar.tsx) expandida resta 108 px al ancho disponible y limita el resultado a un máximo de 620 px. El área de escritura crece entre 60 y 240 px. En paneles estrechos el formulario se ajusta al ancho útil y las acciones se distribuyen en varias filas. El reloj compacto se oculta cuando no cabe junto a la barra superior. Los espacios de la cabecera corresponden a la escala de Tailwind con raíz de 16 px.

## Elevation & Depth

En modo opaco, los paneles usan el tono del marco y los menús flotantes usan la superficie elevada. En modo translúcido, el marco conserva un 80 % de color y el menú elevado un 86 %. El filtro compartido es `blur(18px) saturate(125%) brightness(.7)`. En estas capas el texto auxiliar sube a una luminosidad OKLCH de 0.72.

**The Tonal Hierarchy Rule.** Antes de añadir una sombra, compara el tono del elemento flotante con el de la superficie que cubre. Un menú debe distinguirse incluso sobre un campo abierto.

**Excepciones actuales.** El menú contextual usa `0 12px 32px #0003, 0 3px 8px #0002`. La pregunta de Neko utiliza `shadow-xl`. Mantén estas excepciones en sus componentes.

## Shapes

### Regla obligatoria de superelipses

Toda superficie rectangular con esquinas redondeadas de la extensión usa `corner-shape: squircle`. Aplica `.os-squircle` al elemento que dibuja el fondo, borde o recorte. Incluye paneles, menús y sus filas, pestañas, tarjetas, campos, miniaturas, botones rectangulares y estados vacíos. Si hay varias capas visibles, comprueba cada una. Los pseudoelementos y el inspector de formato en Shadow DOM necesitan su propia regla cuando dibujan la superficie.

**Conserva los radios existentes.** El radio determina el tamaño de la esquina y la superelipse define su curva. Respeta los radios asimétricos, los valores por dispositivo y las animaciones. La escala de la cabecera es una referencia parcial. Un aviso del detector sobre un radio fuera de escala no justifica cambiarlo.

Mantén circulares los discos, las cápsulas y sus indicadores. Conserva las máscaras cóncavas, la silueta orgánica de la pregunta de Neko y las muestras de geometría que representan el diseño del usuario. La regla se limita a los controles de la extensión y nunca modifica los prototipos.

**Verificación en cada cambio visual.** Inspecciona `corner-shape` y los cuatro radios calculados en reposo, al pasar el puntero, con foco y en selección. Comprueba el recorte de las capas internas. En motores sin soporte para `corner-shape`, conserva `border-radius` como alternativa nativa.

## Components

Los seis ejemplos de [Impeccable](.impeccable/design.json) son muestras aisladas. Incluyen estados de foco y pulsación ilustrativos para revisar los controles en el panel. El comportamiento de la extensión se define en los componentes enlazados.

### [Diálogo y acciones](src/components/DialogModal.tsx)

El diálogo estándar agrupa título, campo y acciones sobre un panel con 20 px de relleno. El campo recibe el foco al abrir la edición. Los campos de escritura resaltan su superficie con un cambio tonal y una línea corta de acento en la base. El compositor usa una marca lateral junto a la primera línea. Conserva el contorno visible en botones y selectores, y en campos con colores forzados. Al pasar el puntero, Cancelar sube un nivel tonal y la confirmación aumenta su brillo un 5 %. Eliminar cambia a coral con texto fijo `#1a0b0b`, una excepción actual a la regla de color dinámico.

### [Selector Caelestia](src/components/CaelestiaSelect.tsx)

En Ayuda, usa `CaelestiaSelect` para el filtro de Impeccable y para elegir el tema en paneles estrechos. Los menús nativos `<select>` quedan fuera de esta sección. Al pulsar Escape con la lista abierta, se cierra solo la lista y se conserva la selección.

La cápsula gira el indicador al abrirse. El menú usa 6 px de relleno y filas de 6 px verticales por 12 px horizontales. El puntero resalta la fila con la superficie más clara. La opción elegida conserva el fondo secundario, peso 600 y una marca de verificación. El disparador muestra un contorno tonal con foco de teclado. Comprueba el foco visible en cualquier modificación.

### [Menú contextual](src/components/ContextMenu.tsx)

El menú deja 20 px de margen total en cada eje y limita el ancho a 262 px. Usa 10 px de relleno, desplazamiento interno y texto de 13 px con peso 450 e interlineado 1.3. Su radio y sombra son específicos de este menú.

### Barra de instrucciones y pestañas

Los adjuntos se presentan en cápsulas de hasta 200 px con texto truncado. La pestaña del artboard reúne el título, el estado y las acciones. Durante el redimensionamiento manual se suspenden las transiciones de tamaño para seguir el puntero.

### Controles de apariencia

El tono, la intensidad tonal, la imagen de fondo y la transparencia se comparten entre conversaciones. Con una imagen guardada, muestra «Obtener color dominante» junto a su miniatura.

Para tono e intensidad usa el recorrido atenuado de Gelatina. El degradado es continuo a ambos lados del tirador de 5 × 30 px. El tramo recorrido mide 16 px de alto y el restante 6 px con 43 % de opacidad. Muestra el valor con su unidad al arrastrar o enfocar con el teclado.

### Movimiento

En Nuevo frame, recorta juntos el fondo activo y su texto. Mantén el peso y la posición de las letras durante todo el recorrido, sin modos de mezcla.

Usa los [resortes compartidos](src/lib/motion.ts) para respuestas rápidas y desplazamientos. El cambio de tamaño del dispositivo emplea 330 ms con `cubic-bezier(.28,.82,.34,1.09)` cuando se permite movimiento. Mantén la selección comprensible con movimiento reducido.

Los interruptores y selectores aparecen en su posición final. Reserva el deslizamiento y el estiramiento de 380 ms para una selección que cambie por acción de la persona, incluido el teclado. Abrir un panel, restaurar preferencias, cambiar de sección, crear un frame o reorganizar el formulario debe conservar quietos los indicadores ajenos a la acción. Calcula el recorrido dentro de cada grupo. Comprueba los fotogramas intermedios y las dos uniones del panel lateral con y sin transparencia.

## Do's and Don'ts

### Do:

- **Do** Usa los pares de fondo y texto de la misma familia para las selecciones.
- **Do** Comprueba el foco de teclado y un contraste mínimo de 4.5:1 para texto normal en los dos modos de superficie.

### Don't:

- **Don’t** Traslades los colores de la extensión al HTML de un prototipo.
- **Don’t** Añadas bordes, sombras o fondos anidados a un selector para diferenciar sus estados.
- **Don’t** Uses el verde de confirmación para una puntuación cotidiana.
