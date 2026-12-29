import { build } from 'esbuild';
import { keyTandemNotices } from './keytandem-notices.mjs';
import { copyPublic } from './public-files.mjs';
import { buildEditors } from './monaco/build.mjs';
import { toolIcons } from './tool-icons.mjs';
import { securityMeta, toolPage } from './tool-policy.mjs';
import { iconLink, header, mainTarget, directory, directoryFilters, row, footer, sitemapFiles } from '../vendor/ui/site.mjs';
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { join, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
const output = join(root, '_site');
const revision = process.env.GITHUB_SHA || process.env.WORKERS_CI_COMMIT_SHA || 'local';
const info = { publisher: revision, tools: catalog.tools.map(tool => tool.slug) };
const uiDirectory = join(root, 'vendor', 'ui');
const names = new Set();
for (const { slug } of catalog.tools) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || names.has(slug) || slug === 'vendor')
        throw new Error('Invalid or duplicate tool: ' + slug);
    names.add(slug);
}
await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive: true});
async function copySharedUI() {
    await mkdir(join(output, 'vendor', 'ui'), { recursive: true });
    const manifest = JSON.parse(await readFile(join(root, 'shared-ui.json'), 'utf8'));
    for (const name of ['site.mjs', 'menus.mjs', 'ui.css', 'ui.js']) {
        const hash = createHash('sha256').update(await readFile(join(uiDirectory, name))).digest('hex');
        if (hash !== manifest.hashes[name]) throw new Error('Unexpected UI change: ' + name);
    }
    const files = {};
    for (const name of ['ui.css', 'ui.js']) {
        await cp(join(uiDirectory, name), join(output, 'vendor', 'ui', name));
        files[name] = createHash('sha256').update(await readFile(join(output, 'vendor', 'ui', name))).digest('hex');
    }
    await writeFile(join(output, 'shared-ui.json'), JSON.stringify({ source: manifest.source, files }, null, 2) + '\n');
}
for (const tool of catalog.tools) {
    const { slug } = tool;
    const destination = join(output, slug);
    await copyPublic(join(root, 'tools', slug), destination);
    await readFile(join(destination, 'index.html'));
    const markup = header({site:'tools', home:'../', source:'https://github.com/oz-coden/tools.oz-coden.com/tree/main/tools/'+slug});
    for (const name of ['index.html', ...(slug==='webpage-ide'?['recovery.html']:[])]) {
        const file = join(destination,name);
        const html = await readFile(file,'utf8');
        if (!html.includes('<!-- SITE_HEADER -->')) throw Error('Missing header slot: '+file);
        const body = toolIcons(toolPage(html, tool, name==='recovery.html'))
            .replace('<!-- SITE_HEADER -->', markup)
            .replace(/<main(?=[ >])/, '<main ' + mainTarget);
        await writeFile(file, body.replace('</body>', footer('tools')+'\n</body>'));
    }
}
const accents = {テキスト:'green', データ:'violet', 検索:'violet', 画像:'orange'};
const page = {
    site: 'tools', title: 'Webツール',
    description: 'テキストの整理やコードの編集に使える、ブラウザで動くツールです。',
    notice: '入力は原則としてブラウザ内で処理します。検索や外部画像の読み込み、コード実行時の通信については、各ツールの「入力データと外部通信」をご覧ください。ページの閲覧状況はCloudflare Web Analyticsで集計する場合があります。',
    filters: directoryFilters({name:'ツールを検索',placeholder:'名前や説明で検索',group:'分野',all:'すべての分野'}),
    script: '<script src="catalog.js"></script>',
    rows: catalog.tools.map(item=>row({href:item.slug+'/',title:item.title,description:item.description,
        group:item.category,color:accents[item.category],words:item.titleEn})).join('\n')
};
const catalogPage = options => directory(options).replace('<head>', '<head>\n  '+securityMeta());
await writeFile(join(output,'index.html'),catalogPage(page));
await writeFile(join(output,'404.html'),catalogPage({...page,missing:true}));
await cp(join(root,'catalog.js'),join(output,'catalog.js'));
await copySharedUI();
await buildEditors(root, output);
const keyTandem = await build({
    absWorkingDir: root, metafile: true,
    entryPoints: {script: join(root, 'tools/keytandem/app.ts'), 'replace-worker': join(root, 'tools/keytandem/replace-worker.ts')},
    outdir: join(output, 'keytandem'),
    bundle: true, platform: 'browser', target: 'es2022', minify: true
});
const notices = await keyTandemNotices(root, keyTandem.metafile);
const noticePath = 'keytandem/NOTICE.txt';
if (process.argv.includes('--update-keytandem-notices')) {
    await writeFile(join(root, 'tools', noticePath), notices);
    await writeFile(join(output, noticePath), notices);
} else if ((await readFile(join(output, noticePath), 'utf8')).replace(/\r\n/g, '\n') !== notices) {
    throw Error('Run npm run build -- --update-keytandem-notices and review the license changes');
}
for (const file of ['notice.css', 'workspace.css', 'editor.css', 'editor.js']) {
    await cp(join(root, 'scripts', file), join(output, 'vendor/ui', file));
}
// Version local HTML asset references so cached code cannot be paired with a new page.
async function versionAssets(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = join(directory, entry.name);
        if (entry.isDirectory()) { await versionAssets(file); continue; }
        if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
        let html = await readFile(file, 'utf8');
        if (!html.includes('rel="icon"')) html=html.replace('</head>',iconLink+'\n</head>');
        const references = [...html.matchAll(/\b(?:src|href|data-worker)\s*=\s*(["'])([A-Za-z0-9_.\/-]+\.(?:css|js))\1/g)];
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
const routes = ['/', ...catalog.tools.map(({slug}) => '/' + slug + '/')];
for (const [name, body] of Object.entries(sitemapFiles('https://tools.oz-coden.com', routes))) {
    await writeFile(join(output, name), body);
}
await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log(`Prepared ${catalog.tools.length} static tools in ${output}`);

await cp(join(root, 'decoys.txt'), join(output, '_redirects'));
