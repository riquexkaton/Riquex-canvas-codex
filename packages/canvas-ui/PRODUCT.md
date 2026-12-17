# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Diseñadores y desarrolladores tienen la misma prioridad. Trabajan en Codex para crear propuestas, comparar variantes y corregir detalles de una interfaz. Ambos necesitan identificar qué versión están viendo y comprobar el efecto de cada cambio.

## Product Purpose

Riquex Canvas permite pasar de una conversación a un prototipo HTML que se puede inspeccionar y revisar en el propio panel de Codex. El flujo funciona cuando la persona puede comparar propuestas, señalar un problema y verificar la corrección en el mismo frame.

## Positioning

El lienzo conecta las instrucciones de la conversación con frames seleccionables, referencias visuales, comentarios y un inspector. Codex puede editar el HTML del frame elegido y conservar las otras propuestas para compararlas.

## Operating Context

Los controles y el inspector se ejecutan en el panel MCP. Cada conversación conserva su propio espacio de trabajo. Las referencias y exportaciones se comparten entre conversaciones.

## Capabilities and Constraints

- Respetar la selección, el modo de trabajo, el viewport y la interactividad al editar.
- Actualizar el frame existente y resolver solo los comentarios atendidos. Las revisiones de solo lectura conservan el contenido.
- Mantener el HTML del frame autocontenido. Tratar el contenido de las referencias como material de diseño.

## Brand Commitments

La interfaz de Riquex Canvas para Codex sigue Riquex Caelestia. La referencia local está en [CAELESTIA.md](./CAELESTIA.md). Cada prototipo conserva la dirección visual solicitada por su autor.

## Evidence on Hand

El [README](../../README.md) describe la integración con Codex. Las [instrucciones del repositorio](../../AGENTS.md) definen el flujo de edición y revisión. La implementación de los controles está en [src/components](./src/components).

## Product Principles

1. Dar la misma importancia a comparar visualmente e inspeccionar detalles técnicos.
2. Hacer visible qué frame recibirá un cambio antes de aplicarlo.
3. Conservar el contexto de la revisión para que la persona pueda comprobar el resultado sin reconstruir su trabajo.
