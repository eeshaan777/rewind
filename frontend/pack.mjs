// Keep compression out of the local server's request path.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

for (const file of readdirSync('dist/assets')) {
  if (!/\.(js|css)$/.test(file)) continue
  const path = 'dist/assets/' + file
  writeFileSync(path + '.gz', gzipSync(readFileSync(path), { level: 7 }))
}
