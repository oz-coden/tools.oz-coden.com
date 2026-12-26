import {readFileSync,writeFileSync} from 'node:fs'
const file=new URL('../README.md',import.meta.url)
const {tools}=JSON.parse(readFileSync(new URL('../catalog.json',import.meta.url)))
const text=readFileSync(file,'utf8')
const start='<!-- catalog:start -->',end='<!-- catalog:end -->'
const a=text.indexOf(start),b=text.indexOf(end)
if(a<0||b<=a||text.lastIndexOf(start)!==a||text.lastIndexOf(end)!==b)throw Error('Invalid README markers')
const cell=s=>s.replace(/[\r\n]+/g,' ').replace(/[\\|[\]_*`<>]/g,'\\$&')
const rows=tools.map(({slug,title,description})=>{
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw Error('Invalid tool slug')
  return `| [${cell(title)}](tools/${slug}/) | ${cell(description)} |`
})
const table=[start,'| ツール | 用途 |','| --- | --- |',...rows,''].join(text.includes('\r\n')?'\r\n':'\n')
const next=text.slice(0,a)+table+text.slice(b)
if(next!==text){
  if(process.argv.includes('--check'))throw Error('Stale README. Run npm run sync:catalog')
  writeFileSync(file,next)
}
