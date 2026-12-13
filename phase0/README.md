# Riquex Canvas para Codex · Fase 0

Prueba independiente para Windows con Node 24 y Codex CLI. No inicia Antigravity. La web utiliza selection.json. En MCP, las llamadas con threadId utilizan un archivo por conversación. Sin threadId se usa la selección web.

- npm ci --ignore-scripts
- npm test compila la interfaz y prueba el servidor de aplicación de Codex con CODEX_HOME temporal, además del intercambio entre HTTP y MCP.
- npm start sirve la vista local en http://127.0.0.1:4273. El botón de copia prepara un mensaje para pegarlo en el chat. Detener con Ctrl+C.
- Para probar el panel, compilar con npm run build y registrar node con la ruta absoluta a server.mjs sin argumentos en un perfil de prueba de Codex. Invocar riquex_open. Verificar que se vean ambos iframes, cambiar la selección, ampliar, comprobar el envío voluntario al mismo chat y volver tras cambiar de hilo. El navegador local por sí solo no valida estas funciones.

Las pruebas no instalan un plugin permanente ni envían mensajes. Los metadatos thread y fullscreen son solicitudes al cliente. La lectura del recurso por app-server no confirma su presentación en Desktop.
La carpeta raíz incluye .codex/config.toml para este equipo. Al mover el proyecto, ajustar cwd. Abrir la raíz del proyecto como espacio de trabajo de confianza para que Codex pueda cargar su configuración local.

