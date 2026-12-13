import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const target = new URL('../market/plugins/riquex-canvas/.mcp.json', import.meta.url)
const server = fileURLToPath(new URL('./main.mjs', import.meta.url))
const config = {mcpServers: {riquex_canvas: {command: 'node', args: [server]}}}
await writeFile(target, JSON.stringify(config, null, 2) + '\n')
