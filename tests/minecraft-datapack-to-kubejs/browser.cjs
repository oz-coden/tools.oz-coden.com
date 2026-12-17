const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile, mkdir, mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../../_site/minecraft-datapack-to-kubejs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
    let file = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (file.endsWith('/')) file += 'index.html';
    file = path.resolve(root, '.' + file);
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(body); }
    catch (_) { res.writeHead(404).end(); }
});
const recipe = { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:oak_log' }], result: { item: 'minecraft:oak_planks', count: 4 } };
const file = (name, value) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) });
async function downloadText(download) {
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
}
(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const temp = await mkdtemp(path.join(tmpdir(), 'recipe-browser-'));
    let browser;
    let count = 0;
    const check = async (name, run) => { await run(); console.log('PASS ' + name); count++; };
    try {
        browser = await chromium.launch(process.env.BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
        const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
        const external = [];
        const requests = [];
        await context.route('**/*', route => {
            const request = route.request();
            requests.push({ url: request.url(), method: request.method() });
            if (request.url().startsWith(base + '/')) return route.continue();
            external.push(request.url());
            return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(base);
        await check('batch input keeps successful files and isolates errors without removing output recipes', async () => {
            await page.locator('#file-input').setInputFiles([file('one.json', recipe), file('bad.json', '{'), file('machine.json', { type: 'example:machine', extra: [1, 2, 3] })]);
            await page.waitForFunction(() => document.getElementById('result-count').textContent === '成功 2 / エラー 1');
            const code = await page.locator('#merged-output').inputValue();
            assert.match(code, /event.shapeless/);
            assert.match(code, /event.custom/);
            assert.doesNotMatch(code, /event.remove/);
            assert.equal(await page.locator('.file-card').count(), 3);
            assert.equal(await page.locator('.file-card').nth(1).locator('button').isDisabled(), true);
        });
        await check('combined and individual downloads match the preview, and copying works', async () => {
            let promise = page.waitForEvent('download');
            await page.getByRole('button', { name: 'recipes.jsを保存' }).click();
            let downloaded = await promise;
            assert.equal(downloaded.suggestedFilename(), 'recipes.js');
            assert.equal(await downloadText(downloaded), await page.locator('#merged-output').inputValue());
            await page.getByRole('button', { name: 'まとめてコピー' }).click();
            assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator('#merged-output').inputValue());
            const card = page.locator('.file-card').first();
            await card.locator('summary').click();
            promise = page.waitForEvent('download');
            await card.getByRole('button', { name: '個別に保存' }).click();
            downloaded = await promise;
            assert.equal(downloaded.suggestedFilename(), 'converted_001_one.js');
            assert.equal(await downloadText(downloaded), await card.locator('textarea').inputValue());
        });
        await check('replacement requires IDs and settings invalidate old exports', async () => {
            await page.locator('#replace').check();
            assert.equal(await page.locator('#download-all').isDisabled(), true);
            await page.getByRole('button', { name: '変換する', exact: true }).click();
            assert.equal(await page.locator('#download-all').isDisabled(), true);
            await page.locator('#source-id-0').fill('example:original');
            await page.getByRole('button', { name: '変換する', exact: true }).click();
            const code = await page.locator('#merged-output').inputValue();
            assert.match(code, /event.remove\(\{ id: "example:original" \}\)/);
            assert.doesNotMatch(code, /output:/);
            await page.locator('#replace').uncheck();
        });
        await check('folder input filters non-recipes and infers old and new recipe IDs', async () => {
            for (const directory of ['data/example/recipes/crafting', 'data/example/recipe', 'data/example/loot_tables']) await mkdir(path.join(temp, directory), { recursive: true });
            await writeFile(path.join(temp, 'data/example/recipes/crafting/old.json'), JSON.stringify(recipe));
            await writeFile(path.join(temp, 'data/example/recipe/new.json'), JSON.stringify(recipe));
            await writeFile(path.join(temp, 'data/example/loot_tables/ignored.json'), '{}');
            await page.locator('#folder-input').setInputFiles(temp);
            await page.waitForFunction(() => document.getElementById('source-count').textContent === '2ファイル');
            assert.deepEqual((await page.locator('.source-id').evaluateAll(inputs => inputs.map(input => input.value))).sort(), ['example:crafting/old', 'example:new']);
            assert.match(await page.locator('#merged-output').inputValue(), /kubejs:converted\/example\/crafting\/old/);
        });
        await check('paste changes invalidate results and hostile text stays inert', async () => {
            await page.locator('.paste-details summary').click();
            await page.locator('#paste-name').fill('<img src=x onerror=alert(1)>.json');
            await page.locator('#paste-json').fill(JSON.stringify({ type: 'example:machine', value: '</textarea><img src=x onerror=alert(1)>' }));
            await page.getByRole('button', { name: '貼り付けから変換' }).click();
            assert.equal(await page.locator('#file-list img').count(), 0);
            assert.equal(await page.locator('#file-list h3').innerText(), '<img src=x onerror=alert(1)>.json');
            await page.locator('#paste-json').fill(JSON.stringify(recipe));
            assert.equal(await page.locator('#download-all').isDisabled(), true);
            await page.getByRole('button', { name: '変換する', exact: true }).click();
            assert.match(await page.locator('#merged-output').inputValue(), /event.shapeless/);
            await page.locator('#api').selectOption('legacy');
            await page.getByRole('button', { name: '変換する', exact: true }).click();
            assert.match(await page.locator('#merged-output').inputValue(), /^onEvent\("recipes"/);
        });
        await check('drop input converts JSON and rejects oversized files without active stale exports', async () => {
            await page.locator('#drop-zone').evaluate((el, text) => {
                const transfer = new DataTransfer();
                transfer.items.add(new File([text], 'dropped.json', { type: 'application/json' }));
                el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
            }, JSON.stringify(recipe));
            await page.waitForFunction(() => document.querySelector('.file-card h3')?.textContent === 'dropped.json');
            assert.match(await page.locator('#merged-output').inputValue(), /event.shapeless/);
            await page.locator('#file-input').setInputFiles(file('large.json', ' '.repeat(1024 * 1024 + 1)));
            await page.waitForFunction(() => document.getElementById('result-count').textContent === '成功 0 / エラー 1');
            assert.equal(await page.locator('#download-all').isDisabled(), true);
        });
        await check('mobile layout fits, shared themes work and clearing removes content', async () => {
            await page.locator('#file-input').setInputFiles(file('view.json', recipe));
            await page.waitForFunction(() => document.getElementById('result-count').textContent === '成功 1 / エラー 0');
            await page.locator('[data-oz-theme]').selectOption('dark');
            for (const width of [360, 390, 1280]) {
                await page.setViewportSize({ width, height: 900 });
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'overflow at ' + width);
            }
            await page.setViewportSize({ width: 1280, height: 900 });
            await mkdir(path.join(__dirname, '../../test-results/minecraft-datapack-to-kubejs'), { recursive: true });
            await page.screenshot({ path: path.join(__dirname, '../../test-results/minecraft-datapack-to-kubejs/recipes-desktop.png'), fullPage: true });
            await page.getByRole('button', { name: 'すべてクリア', exact: true }).click();
            assert.equal(await page.locator('.file-card').count(), 0);
            assert.equal(await page.locator('#merged-output').inputValue(), '');
            assert.equal(await page.locator('#paste-json').inputValue(), '');
        });
        await check('conversion never uploads input or stores recipes in localStorage', async () => {
            assert.deepEqual(external, []);
            assert.ok(requests.every(request => request.method === 'GET'));
            assert.ok(requests.every(request => ['/', '/style.css', '/script.js', '/converter.js', '/vendor/ui/ui.js', '/vendor/ui/ui.css', '/vendor/ui/notice.css'].includes(new URL(request.url).pathname)));
            assert.ok((await page.evaluate(() => Object.keys(localStorage))).every(key => key === 'oz-theme'));
            await page.reload();
            assert.equal(await page.locator('.file-card').count(), 0);
        });
        assert.deepEqual(errors, []);
        await context.close();
        console.log(`${count} recipe browser checks passed`);
    } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); await rm(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
