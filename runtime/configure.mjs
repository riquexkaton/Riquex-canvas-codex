import {writeFile} from 'node:fs/promises'
import {serverCommand} from './server-command.mjs'

const target = new URL('../market/plugins/riquex-canvas/.mcp.json', import.meta.url)
const server=serverCommand(process.argv[2]?.replace(/^--/,''))
const config={mcpServers:{riquex_canvas:server}}
await writeFile(target, JSON.stringify(config, null, 2) + '\n')
console.log('Riquex Canvas MCP',server.command,...server.args)
