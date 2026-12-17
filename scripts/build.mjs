import { securityMeta, toolPage } from './tool-policy.mjs';
import { iconLink, header, directory, row, footer } from '../shared/ui/site.mjs';
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { join, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
const output = join(root, '_site');
const revision = process.env.GITHUB_SHA || process.env.WORKERS_CI_COMMIT_SHA || 'local';
const info = { publisher: revision, tools: catalog.tools.map(tool => tool.slug) };
const uiDirectory = join(root, 'shared', 'ui');
const names = new Set();
for (const { slug } of catalog.tools) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || names.has(slug) || slug === 'vendor')
        throw new Error('Invalid or duplicate tool: ' + slug);
    names.add(slug);
}
await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive: true});
async function ui(target) {
    await mkdir(join(target, 'vendor', 'ui'), { recursive: true });
    const files = {};
    for (const name of ['ui.css', 'ui.js', 'LICENSE']) {
        await cp(join(uiDirectory, name), join(target, 'vendor', 'ui', name));
        files[name] = createHash('sha256').update(await readFile(join(target, 'vendor', 'ui', name))).digest('hex');
    }
    await writeFile(join(target, 'shared-ui.json'), JSON.stringify({ repository: 'oz-coden/tools.oz-coden.com', directory: 'shared/ui', commit: revision, files }, null, 2) + '\n');
}
const excluded = new Set(['node_modules', 'tests', 'scripts', 'package.json', 'package-lock.json', 'README.md', 'CNAME']);
async function copyPublic(from, to) {
    await mkdir(to, { recursive: true });
    for (const entry of await readdir(from, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || excluded.has(entry.name)) continue;
        if (entry.isDirectory()) await copyPublic(join(from, entry.name), join(to, entry.name));
        else if (entry.isFile() && (entry.name === 'LICENSE' || /\.(?:html|css|js|json|txt|svg|png|jpe?g|webp|ico|woff2?)$/i.test(entry.name))) await cp(join(from, entry.name), join(to, entry.name));
    }
}
for (const tool of catalog.tools) {
    const { slug } = tool;
    const destination = join(output, slug);
    await copyPublic(join(root, 'tools', slug), destination);
    for (const file of ['index.html', 'LICENSE']) await readFile(join(destination, file));
    await ui(destination);
    await cp(join(root,'scripts/notice.css'),join(destination,'vendor/ui/notice.css'));
    if (slug==='webpage-ide') {
        const source=join(root,'node_modules/monaco-editor');
        const target=join(destination,'vendor/monaco');
        await cp(join(source,'min/vs'),join(target,'vs'),{recursive:true});
        for (const name of ['LICENSE','ThirdPartyNotices.txt']) await cp(join(source,name),join(target,name));
    }
    const markup = header({site:'tools', home:'../', source:'https://github.com/oz-coden/tools.oz-coden.com/tree/main/tools/'+slug});
    for (const name of ['index.html', ...(slug==='webpage-ide'?['recovery.html']:[])]) {
        const file = join(destination,name);
        const html = await readFile(file,'utf8');
        if (!html.includes('<!-- SITE_HEADER -->')) throw Error('Missing header slot: '+file);
        const body = toolPage(html, tool, name==='recovery.html').replace('<!-- SITE_HEADER -->', markup);
        // The IDE uses the entire viewport for the editor and preview.
        const immersive = slug === 'webpage-ide' && name === 'index.html';
        await writeFile(file, immersive ? body : body.replace('</body>', footer('tools')+'\n</body>'));
    }
}
const accents = {テキスト:'green', データ:'violet', 検索:'violet', 画像:'orange'};
const page = {
    site: 'tools', title: 'Webツール',
    description: 'テキストの整理やコードの編集に使える、ブラウザで動くツールです。',
    notice: '入力は原則としてブラウザ内で処理します。検索や外部画像の読み込み、コード実行時の通信については、各ツールの「入力データと外部通信」をご覧ください。ページの閲覧状況はCloudflare Web Analyticsで集計する場合があります。',
    filters: `<div id="filters" hidden>
            <input type="search" id="query" aria-label="ツールを検索" placeholder="名前や説明で検索">
            <select id="category" aria-label="分野"><option value="">すべての分野</option></select>
            <button type="button" class="ui-button" id="reset">クリア</button>
        </div>
        <p role="status" id="result"></p>`,
    script: '<script src="catalog.js"></script>',
    rows: catalog.tools.map(item=>row({href:item.slug+'/',title:item.title,description:item.description,
        group:item.category,color:accents[item.category]})).join('\n')
};
const catalogPage = options => directory(options).replace('<head>', '<head>\n  '+securityMeta());
await writeFile(join(output,'index.html'),catalogPage(page));
await writeFile(join(output,'404.html'),catalogPage({...page,missing:true}));
await cp(join(root,'catalog.js'),join(output,'catalog.js'));
await cp(join(root, 'LICENSE'), join(output, 'LICENSE'));
await ui(output);
// Preserve bookmarks to the former games directory, including deep links.
await writeFile(join(output,'_redirects'), [
    '/errors https://play.oz-coden.com/errors/ 308',
    '/errors/ https://play.oz-coden.com/errors/ 308',
    '/errors/* https://play.oz-coden.com/errors/:splat 308',
    ''
].join('\n'));
// Version local HTML asset references so cached code cannot be paired with a new page.
async function versionAssets(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = join(directory, entry.name);
        if (entry.isDirectory()) { await versionAssets(file); continue; }
        if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
        let html = await readFile(file, 'utf8');
        if (!html.includes('rel="icon"')) html=html.replace('</head>',iconLink+'\n</head>');
        const references = [...html.matchAll(/\b(?:src|href)\s*=\s*(["'])([A-Za-z0-9_.\/-]+\.(?:css|js))\1/g)];
        for (const match of references) {
            const asset = match[2];
            
            const target = asset.startsWith('/') ? resolve(output,asset.slice(1)) : resolve(directory, asset);
            if (!target.startsWith(output + sep)) continue;
            const hash = createHash('sha256').update(await readFile(target)).digest('hex').slice(0, 12);
            html = html.replace(match[0], match[0].replace(asset, `${asset}?v=${hash}`));
        }
        await writeFile(file, html);
    }
}
await versionAssets(output);
// Keep automatic analytics and other HTML transforms out of the sandbox runner.
await writeFile(join(output,'_headers'),'/webpage-ide/runner*\n  Cache-Control: public, no-transform, max-age=0, must-revalidate\n  Referrer-Policy: no-referrer\n');
await writeFile(join(output, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
await writeFile(join(output, '.nojekyll'), '');
if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, 'changed=true\n', { flag: 'a' });
console.log(`Prepared ${catalog.tools.length} static tools in ${output}`);
