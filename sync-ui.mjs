// Refresh the vendored distribution from a checked-out copy of the UI source.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

import './scripts/catalog-readme.mjs'

const source = process.argv[2]
if (!source) throw Error('npm run sync:ui -- ../oz-coden.com')
const content = ['site.mjs','menus.mjs','ui.css','ui.js'].map(name =>
  [name,readFileSync(join(source,'shared/ui',name))])
mkdirSync('vendor/ui',{recursive:true})
const hashes = {}
for (const [name,bytes] of content) {
  hashes[name]=createHash('sha256').update(bytes).digest('hex')
  writeFileSync('vendor/ui/'+name,bytes)
}
writeFileSync('shared-ui.json',JSON.stringify({source:'oz-coden/oz-coden.com/shared/ui',hashes},null,2)+'\n')
