// Aplica las migraciones de todas las bases D1 (núcleo + módulos).
//   node scripts/migrate-all.mjs --local | --remote
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const target = process.argv.includes('--remote') ? '--remote' : '--local'
const config = readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8')
const names = [...config.matchAll(/"database_name":\s*"([^"]+)"/g)].map(m => m[1])
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

let failed = 0
for (const name of names) {
  console.log(`\n== ${name} (${target.slice(2)})`)
  const r = spawnSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', name, target], { cwd: root, stdio: 'inherit', env: { ...process.env, CI: '1' } })
  if (r.status !== 0) failed++
}
if (failed) { console.error(`\n${failed} base(s) con error`); process.exit(1) }
