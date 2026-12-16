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
for (const { slug } of catalog.tools) {
    const destination = join(output, slug);
    await copyPublic(join(root, 'tools', slug), destination);
    for (const file of ['index.html', 'LICENSE']) await readFile(join(destination, file));
    await ui(destination);
}
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const cards = catalog.tools.map(item => `<a class="tool-card" data-group="${escape(item.category)}" href="${item.slug}/"><span class="ui-eyebrow">${escape(item.category)}</span><h2>${escape(item.title)}</h2><p>${escape(item.description)}</p></a>`).join('\n');
await writeFile(join(output, 'index.html'), (await readFile(join(root, 'index.html'), 'utf8')).replace('<!-- TOOL_CARDS -->', cards));
await cp(join(root, '404.html'), join(output, '404.html'));
await cp(join(root, 'style.css'), join(output, 'style.css'));
await cp(join(root, 'LICENSE'), join(output, 'LICENSE'));
await ui(output);
// Version local HTML asset references so cached code cannot be paired with a new page.
async function versionAssets(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = join(directory, entry.name);
        if (entry.isDirectory()) { await versionAssets(file); continue; }
        if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
        let html = await readFile(file, 'utf8');
        const references = [...html.matchAll(/\b(?:src|href)\s*=\s*(["'])([A-Za-z0-9_.\/-]+\.(?:css|js))\1/g)];
        for (const match of references) {
            const asset = match[2];
            if (asset.startsWith('/')) continue;
            const target = resolve(directory, asset);
            if (!target.startsWith(output + sep)) continue;
            const hash = createHash('sha256').update(await readFile(target)).digest('hex').slice(0, 12);
            html = html.replace(match[0], match[0].replace(asset, `${asset}?v=${hash}`));
        }
        await writeFile(file, html);
    }
}
await versionAssets(output);
await writeFile(join(output, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
await writeFile(join(output, '.nojekyll'), '');
if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, 'changed=true\n', { flag: 'a' });
console.log(`Prepared ${catalog.tools.length} static tools in ${output}`);
