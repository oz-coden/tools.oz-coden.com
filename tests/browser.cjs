const assert = require('node:assert/strict');
const { readFile, mkdir, access, readdir } = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const catalog = require('../catalog.json');
const { siteServer, root } = require('./site-server.cjs');
const server = siteServer();
(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let browser;
    let count = 0;
    const check = async (name, run) => { await run(); console.log('PASS ' + name); count++; };
    try {
        browser = await chromium.launch(process.env.BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
        const context = await browser.newContext();

        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await check('all tools share disclosure and isolate analytics from ordinary network requests', async () => {
            const probe = await context.newPage();
            const requests = [];
            const unexpected = [];
            await probe.route('**/*', async route => {
                const url = new URL(route.request().url());
                if (url.origin === base) return route.continue();
                requests.push(url.href);
                if (url.href === 'https://static.cloudflareinsights.com/beacon.min.js') {
                    return route.fulfill({contentType:'application/javascript',body:'window.testBeacon=true;'});
                }
                return route.fulfill({headers:{'access-control-allow-origin':'*'},body:'ok'});
            });
            probe.on('console', msg => {
                if (/content security policy/i.test(msg.text()) && !msg.text().includes('blocked.invalid')) unexpected.push(msg.text());
            });
            for (const tool of [...catalog.tools, {slug:'webpage-ide/recovery.html'}]) {
                requests.length=0;
                await probe.goto(base+'/'+tool.slug+(tool.title?'/':''));
                if (tool.slug==='webpage-ide') await probe.locator('#run-preview:enabled').waitFor();
                if (tool.title) assert.equal(await probe.locator('h1').innerText(),tool.title);
                assert.equal(await probe.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);
                assert.equal(await probe.locator('[onclick]').count(),0);
                await probe.locator('.tool-data summary').click();
                assert.match(await probe.locator('.tool-data').innerText(),/Cloudflare Web Analytics/);
                assert.deepEqual(requests,[],tool.slug);
                await probe.addScriptTag({url:'https://static.cloudflareinsights.com/beacon.min.js'});
                const result=await probe.evaluate(async()=>{
                    const allowed=await fetch('https://tools.oz-coden.com/cdn-cgi/rum',{method:'POST'}).then(r=>r.ok);
                    const blocked=await fetch('https://blocked.invalid/').then(()=>false,()=>true);
                    return [window.testBeacon,allowed,blocked];
                });
                assert.deepEqual(result,[true,true,true]);
                assert.deepEqual(requests,['https://static.cloudflareinsights.com/beacon.min.js','https://tools.oz-coden.com/cdn-cgi/rum']);
            }
            await probe.close();
            assert.deepEqual(unexpected,[]);
        });
        await check('shared directory layout and games link across both sites', async () => {
            const { directory, row } = await import('../vendor/ui/site.mjs');
            const rows = row({ href:'/github', title:'GitHub', group:'/github', description:'oz-coden', copy:true });
            const link = directory({site:'link',title:'リンク集',description:'リンク一覧',rows});
            await page.route(base + '/sample-link', r => r.fulfill({ contentType:'text/html', body:link }));
            for (const width of [320,390,768,1280]) {
                await page.setViewportSize({ width, height: 860 });
                let reference;
                for (const path of ['/', '/sample-link']) {
                    await page.goto(base + path);
                    const metrics = await page.evaluate(() => ['header', 'main', 'h1', '.ui-nav', '.ui-heading p'].map(q => {
                        const {x,y,width,height}=document.querySelector(q).getBoundingClientRect();
                        return [x,y,width,...(q==='main'||q==='.ui-heading p'?[]:[height])];
                    }));
                    if (reference) assert.deepEqual(metrics,reference);
                    reference=metrics;
                    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
                    const footer = page.locator('.ui-site-footer');
                    assert.deepEqual(await footer.locator('a').evaluateAll(links=>links.map(a=>a.href)),[
                        'https://oz-coden.com/legal/', 'https://oz-coden.com/legal/#section-privacy', 'https://play.oz-coden.com/errors/'
                    ]);
                    const hub = footer.locator('a[href="https://play.oz-coden.com/errors/"]');
                    assert.equal(await hub.count(),1);
                    assert.equal(await hub.innerText(),'ゲームと小ネタ');
                    assert.equal(await hub.getAttribute('href'),'https://play.oz-coden.com/errors/');
                    assert.equal(await page.locator('#ice, #freezer').count(),0);
                }
            }
            await page.unroute(base + '/sample-link');
            await page.setViewportSize({width:1280,height:720});
        });
        await check('former game paths are missing and the Tools 404 links directly to Play', async () => {
            const rules = await readFile(path.join(root,'_redirects'),'utf8').catch(error => {
                if (error.code !== 'ENOENT') throw error;
                return '';
            });
            assert.doesNotMatch(rules, /^\s*\/errors(?:\/|\s|$)/m);
            for (const pathname of ['/errors', '/errors/', '/errors/404/']) {
                const response = await context.request.get(base + pathname, { maxRedirects: 0 });
                assert.equal(response.status(), 404, pathname);
            }
            await page.goto(base+'/404.html');
            assert.equal(await page.getByText('迷路で遊ぶ').getAttribute('href'),'https://play.oz-coden.com/errors/404/');
        });
        await check('all tools and recovery share one versioned UI directory', async () => {
            const routes = catalog.tools.map(({slug}) => slug + '/index.html');
            const editors = ['webpage-ide/index.html', 'markdown-editor/index.html', 'diff-merge/index.html'];
            for (const file of ['ui.js', 'ui.css', 'notice.css', 'workspace.css', 'editor.css', 'editor.js']) {
                const asset = '/vendor/ui/' + file;
                const hash = createHash('sha256').update(await readFile(path.join(root, asset))).digest('hex').slice(0, 12);
                for (const route of [...routes, 'webpage-ide/recovery.html', 'index.html', '404.html']) {
                    if (['notice.css', 'workspace.css'].includes(file) && !route.includes('/')) continue;
                    const html = await readFile(path.join(root, route), 'utf8');
                    const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
                        .map(match => new URL(match[1], base + '/' + route))
                        .filter(url => url.pathname.endsWith('/' + file));
                    const expected = !file.startsWith('editor.') || editors.includes(route);
                    assert.deepEqual(urls.map(url => url.href), expected ? [base + asset + '?v=' + hash] : [], route);
                }
            }
            for (const {slug} of catalog.tools) {
                for (const entry of ['vendor/ui', 'shared-ui.json']) {
                    await assert.rejects(access(path.join(root, slug, entry)), {code:'ENOENT'});
                }
            }
        });
        await check('index links to every catalog application', async () => {
            await page.goto(base);
            assert.equal(await page.locator('.tool-card').count(), catalog.tools.length);
            for (const link of await page.locator('.tool-card').all()) assert.equal((await page.request.get(new URL(await link.getAttribute('href'), base).href)).status(), 200);
            for (const route of ['', ...catalog.tools.map(tool => tool.slug + '/')]) {
                const html = await readFile(path.join(root, route, 'index.html'), 'utf8');
                for (const match of html.matchAll(/(?:src|href)=["']([^"'?]+\.(?:js|css))\?v=([a-f0-9]{12})["']/g)) {
                    const content = await readFile(path.join(root, route, match[1]));
                    assert.equal(match[2], createHash('sha256').update(content).digest('hex').slice(0, 12));
                }
                assert.match(html, /script\.js\?v=[a-f0-9]{12}|ui\.js\?v=[a-f0-9]{12}/);
                const { isTermsFile } = await import('../scripts/public-files.mjs');
                const source = path.join(__dirname, '../tools', route);
                const originals = route ? (await readdir(source)).filter(isTermsFile).sort() : [];
                const published = (await readdir(path.join(root,route))).filter(isTermsFile).sort();
                assert.deepEqual(published, originals, 'Unexpected or missing notice in /' + route);
                const probes = route ? ['LICENSE', 'COPYING', 'NOTICE'] : ['LICENSE', 'vendor/ui/LICENSE'];
                for (const file of new Set([...probes, ...originals])) {
                    const response = await page.request.get(base + '/' + route + file);
                    const exists = originals.includes(file);
                    assert.equal(response.status(), exists ? 200 : 404, route + file);
                    if (exists) assert.deepEqual(await response.body(), await readFile(path.join(source, file)));
                }
            }
        });
        await check('dummy text generation handles presets, repeat mode, Unicode and limits', async () => {
            await page.goto(base + '/dummy-text-generator/');
            assert.equal((await page.locator('#outputText').inputValue()).length, 400);
            await page.locator('#textSource').selectOption('custom');
            await page.locator('#customString').fill('😀a');
            await page.locator('#countValue').fill('3');
            await page.getByRole('button', { name: 'テキストを生成する' }).click();
            assert.equal(await page.locator('#outputText').inputValue(), '😀a😀');
            await page.locator('#generateMode').selectOption('repeat');
            await page.locator('#countValue').fill('2');
            await page.getByRole('button', { name: 'テキストを生成する' }).click();
            assert.equal(await page.locator('#outputText').inputValue(), '😀a😀a');
            await page.locator('#countValue').fill('1000001');
            await page.getByRole('button', { name: 'テキストを生成する' }).click();
            assert.match(await page.locator('#tool-status').innerText(), /100万/);
        });
        await check('JSON renders input as text and produces valid property paths', async () => {
            await page.goto(base + '/json-visualizer/');
            await page.locator('#jsonInput').fill(JSON.stringify({ 'odd.key': '<img src=x onerror="document.body.dataset.xss=1">', '"quoted"': null, list: [true, 12] }));
            await page.getByRole('button', { name: '解析する', exact: true }).click();
            assert.equal(await page.locator('#outputArea img').count(), 0);
            assert.equal(await page.locator('body').getAttribute('data-xss'), null);
            assert.ok((await page.locator('.path').allTextContents()).includes('data["odd.key"]'));
            assert.ok((await page.locator('.path').allTextContents()).includes('data.list[1]'));
            await page.locator('#jsonInput').fill('{ "a": <img src=x onerror=alert(1)> }');
            await page.getByRole('button', { name: '解析する', exact: true }).click();
            assert.match(await page.locator('#json-status').innerText(), /失敗/);
            assert.equal(await page.locator('#json-status img').count(), 0);
            await page.locator('#jsonFile').setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from('{"fromFile":7}') });
            await page.getByText('data.fromFile', { exact: true }).waitFor();
        });
        await check('Nexus tolerates damaged storage and builds encoded searches', async () => {
            await page.goto(base + '/nexus-search/');
            await page.evaluate(() => { localStorage.setItem('search_history', '{}'); localStorage.setItem('bookmarks', 'broken'); localStorage.setItem('search_engine_pref', 'untrusted.example/?'); });
            await page.reload();
            await page.evaluate(() => { window.open = (...args) => { window.lastSearch = args; return null; }; });
            await page.locator('#search_key').fill('<img src=x onerror=alert(1)>');
            await page.getByRole('button', { name: '検索', exact: true }).click();
            const opened = await page.evaluate(() => window.lastSearch);
            assert.equal(new URL(opened[0]).hostname, 'www.google.com');
            assert.equal(new URL(opened[0]).searchParams.get('q'), '<img src=x onerror=alert(1)>');
            assert.equal(opened[2], 'noopener,noreferrer');
            assert.equal(await page.locator('#history_dropdown img').count(), 0);
            await page.locator('#adv_all').fill('example');
            await page.locator('#adv_site').fill('ac.jp edu');
            await page.getByRole('button', { name: '詳細検索を実行' }).click();
            assert.match(new URL((await page.evaluate(() => window.lastSearch))[0]).searchParams.get('q'), /\(site:ac.jp OR site:edu\)/);
        });
        await check('Nexus bookmarks escape titles, restrict URL protocols and persist', async () => {
            await page.getByRole('button', { name: '＋ 追加' }).click();
            await page.locator('#modal_title').fill('<img src=x onerror=alert(1)>');
            await page.locator('#modal_url').fill('javascript:alert(1)');
            await page.getByRole('button', { name: '保存', exact: true }).click();
            assert.equal(await page.locator('#bookmark_modal').evaluate(dialog => dialog.open), true);
            await page.locator('#modal_url').fill('example.com');
            await page.getByRole('button', { name: '保存', exact: true }).click();
            assert.equal(await page.locator('.bookmark-card img').count(), 0);
            assert.equal(await page.locator('.bookmark-card a').getAttribute('href'), 'https://example.com/');
            await page.reload();
            assert.equal(await page.locator('.bookmark-card').count(), 1);
            await page.locator('.bookmark-card button').click();
            await page.getByRole('button', { name: '削除する', exact: true }).click();
            assert.equal(await page.locator('.bookmark-card').count(), 0);
        });
        await check('regular expression worker generates matching results and rejects invalid or excessive patterns', async () => {
            await page.goto(base + '/random-re-visualizer/');
            await page.waitForFunction(() => document.getElementById('output-area').textContent.startsWith('候補 1:'));
            const lines = (await page.locator('#output-area').innerText()).split('\n');
            assert.equal(lines.length, 5);
            for (const line of lines) assert.match(JSON.parse(line.replace(/^候補 \d: /, '')), /^[a-zA-Z0-9]{5,10}$/);
            for (const pattern of ['(', 'a{1000000000}', '(?!)']) {
                await page.locator('#regex-pattern').fill(pattern);
                await page.getByRole('button', { name: '一致する候補を生成する' }).click();
                await page.waitForFunction(() => document.getElementById('output-area').textContent.startsWith('エラー:'));
            }
        });
        await check('text analysis counts Unicode and clears with Escape', async () => {
            await page.goto(base + '/text-analyzer/');
            await page.locator('#text-input').fill('😀a\n日本');
            assert.equal(await page.locator('#count-chars-all').innerText(), '4');
            assert.equal(await page.locator('#count-lines').innerText(), '2');
            await page.locator('#text-input').press('Escape');
            assert.equal(await page.locator('#count-chars-all').innerText(), '0');
        });
        await check('2D code generator renders locally, saves PNG and invalidates edited output', async () => {
            await page.goto(base + '/2d-code-generator/');
            await page.locator('#qr-input').fill('https://example.com/ 日本語');
            await page.getByRole('button', { name: '二次元コードを生成', exact: true }).click();
            assert.equal(await page.getByRole('img', { name: '生成した二次元コード' }).count(), 1);
            const downloadPromise = page.waitForEvent('download');
            await page.getByRole('button', { name: 'PNGを保存' }).click();
            assert.equal((await downloadPromise).suggestedFilename(), '2d-code.png');
            await page.locator('#qr-input').fill('changed');
            assert.equal(await page.locator('#save-png').isDisabled(), true);
        });
        await check('JSON output is a keyboard stop only while it overflows', async () => {
            await page.goto(base + '/json-visualizer/');
            const region = page.getByRole('region', { name: '解析結果' });
            await page.fill('#jsonInput', JSON.stringify(Array(50).fill('x'.repeat(300))));
            await page.click('#parse-json');
            await page.focus('#jsonFile');
            await page.keyboard.press('Tab');
            assert.equal(await region.evaluate(el => document.activeElement === el), true);
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowDown');
            await page.waitForFunction(() => {
                const el = document.getElementById('outputArea');
                return el.scrollTop > 0 && el.scrollLeft > 0;
            });
            await page.keyboard.press('Shift+Tab');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'jsonFile');
            await page.fill('#jsonInput', '{}');
            await page.click('#parse-json');
            assert.equal(await region.getAttribute('tabindex'), null);
            await page.click('#reset-json');
            assert.equal(await region.getAttribute('tabindex'), null);
        });
        await check('JSON preserves numeric source text and access paths, and reset cancels file reads', async () => {
            await page.goto(base + '/json-visualizer/');
            await page.locator('#jsonInput').fill('{"large":9007199254740993,"overflow":1e400,"decimal":1.0000000000000001}');
            await page.getByRole('button', { name: '解析する', exact: true }).click();
            const output = await page.locator('#outputArea').innerText();
            assert.match(output, /data.large = 9007199254740993/);
            assert.match(output, /data.overflow = 1e400/);
            assert.match(output, /data.decimal = 1.0000000000000001/);
            await page.evaluate(() => { const Original = FileReader; window.FileReader = class extends Original { readAsText(file) { setTimeout(() => super.readAsText(file), 150); } }; });
            await page.locator('#jsonFile').setInputFiles({ name: 'delayed.json', mimeType: 'application/json', buffer: Buffer.from('{"old":true}') });
            await page.getByRole('button', { name: 'リセット', exact: true }).click();
            await page.waitForTimeout(250);
            assert.equal(await page.locator('#jsonInput').inputValue(), '');
            assert.equal(await page.locator('#outputArea').innerText(), '');
            assert.equal(await page.locator('#jsonFile').evaluate(el => el.files.length), 0);
            await page.locator('#jsonFile').setInputFiles({ name: 'delayed.json', mimeType: 'application/json', buffer: Buffer.from('{"old":true}') });
            await page.locator('#jsonInput').fill('{"new":true}');
            await page.waitForTimeout(250);
            assert.equal(await page.locator('#jsonInput').inputValue(), '{"new":true}');
            await page.locator('#jsonInput').fill('['.repeat(20000) + '1' + ']'.repeat(20000));
            await page.getByRole('button', { name: '解析する', exact: true }).click();
            assert.match(await page.locator('#outputArea').innerText(), /深さ100で省略/);
            await page.evaluate(() => {
                const nativeParse = JSON.parse;
                JSON.parse = (text, reviver) => nativeParse(text, reviver && function (key, value) { return reviver.call(this, key, value); });
            });
            await page.locator('#jsonInput').fill('{"large":9007199254740993,"overflow":1e400}');
            await page.getByRole('button', { name: '解析する', exact: true }).click();
            assert.match(await page.locator('#outputArea').innerText(), /data.large = ≈ 9007199254740992/);
            assert.match(await page.locator('#outputArea').innerText(), /数値範囲外/);
            assert.match(await page.locator('#json-status').innerText(), /概算表示/);
        });
        await check('Nexus recovers from a whitespace bookmark title without editing a valid URL', async () => {
            await page.goto(base + '/nexus-search/');
            await page.locator('#add_bookmark_btn').click();
            await page.locator('#modal_title').fill('   '); await page.locator('#modal_url').fill('https://example.com/');
            await page.getByRole('button', { name: '保存', exact: true }).click();
            assert.equal(await page.locator('#modal_url').evaluate(el => el.checkValidity()), true);
            await page.locator('#modal_title').fill('Recovered bookmark');
            await page.getByRole('button', { name: '保存', exact: true }).click();
            assert.equal(await page.locator('#bookmark_modal').isVisible(), false);
            assert.equal(await page.getByRole('link', { name: 'Recovered bookmark', exact: true }).count(), 1);
        });
        await check('text counts ignore whitespace-only sentence and paragraph fragments', async () => {
            await page.goto(base + '/text-analyzer/');
            await page.locator('#text-input').fill('こんにちは。\n');
            assert.equal(await page.locator('#count-sentences').innerText(), '1');
            await page.locator('#text-input').fill('   \n\t');
            assert.equal(await page.locator('#count-sentences').innerText(), '0');
            assert.equal(await page.locator('#count-paragraphs').innerText(), '0');
        });
        await check('empty custom text is rejected and Enter submits valid text', async () => {
            await page.goto(base + '/dummy-text-generator/');
            await page.locator('#textSource').selectOption('custom');
            await page.locator('#customString').fill('');
            await page.getByRole('button', { name: 'テキストを生成する' }).click();
            assert.match(await page.locator('#tool-status').innerText(), /入力してください/);
            assert.equal(await page.locator('#outputText').inputValue(), '');
            assert.equal(await page.locator('#copyBtn').isDisabled(), true);
            await page.locator('#customString').fill('日本語'); await page.locator('#countValue').fill('4');
            await page.locator('#countValue').press('Enter');
            assert.equal(await page.locator('#outputText').inputValue(), '日本語日');
        });
        await check('reading speed, punctuation, clearing and undo use the current draft', async () => {
            await page.goto(base + '/text-analyzer/');
            const input = page.locator('#text-input');
            await input.fill('😀'.repeat(292));
            await page.fill('#reading-speed', '292');
            assert.equal(await page.textContent('#count-reading-time'), '約 1分 0秒');
            await page.fill('#reading-speed', '0');
            assert.equal(await page.getAttribute('#reading-speed', 'aria-invalid'), 'true');
            await input.fill('え？ はい！\nOK.');
            assert.equal(await page.textContent('#count-sentences'), '3');
            await page.click('#clear');
            await page.click('#undo-clear');
            assert.equal(await input.inputValue(), 'え？ はい！\nOK.');
            await input.press('Escape');
            await input.fill('次');
            assert.equal(await page.locator('#undo-clear').isVisible(), false);
        });
        await check('dummy text handles surrogate pairs and invalidates stale results', async () => {
            await page.goto(base + '/dummy-text-generator/');
            await page.selectOption('#textSource','custom');
            await page.fill('#customString','😀ab');
            for (const n of [1, 3, 4, 7]) {
                await page.fill('#countValue', String(n));
                assert(await page.locator('#copyBtn').isDisabled());
                await page.press('#countValue','Enter');
                assert.equal(await page.inputValue('#outputText'), Array.from('😀ab'.repeat(3)).slice(0,n).join(''));
            }
        });
        await check('regex edits cancel pending work and Enter starts fresh results', async () => {
            await page.goto(base + '/random-re-visualizer/');
            await page.fill('#regex-pattern','^abc$');
            await page.press('#regex-pattern','Enter');
            await page.fill('#regex-pattern','^xyz$');
            assert.equal(await page.textContent('#output-area'), '');
            await page.press('#regex-pattern','Enter');
            await page.waitForFunction(() => document.querySelector('#output-area').textContent.includes('"xyz"'));
            await page.fill('#regex-flags','i');
            assert.equal(await page.textContent('#output-area'), '');
        });
        await check('recipe converter produces KubeJS and requires IDs for replacement', async () => {
            await page.goto(base + '/minecraft-datapack-to-kubejs/');
            await page.locator('.paste-details summary').click();
            await page.getByRole('button', { name: 'サンプルを入力', exact: true }).click();
            await page.getByRole('button', { name: '貼り付けから変換', exact: true }).click();
            assert.match(await page.locator('#merged-output').inputValue(), /event.shaped/);
            assert.doesNotMatch(await page.locator('#merged-output').inputValue(), /event.remove/);
            await page.locator('#replace').check();
            assert.equal(await page.locator('#download-all').isDisabled(), true);
            await page.getByRole('button', { name: '変換する', exact: true }).click();
            assert.equal(await page.locator('#download-all').isDisabled(), true);
        });
        await check('Markdown Editor renders from its published path using the bundled worker', async () => {
            await page.goto(base + '/markdown-editor/');
            await page.frameLocator('#preview').getByRole('heading', { name: 'Markdown Editor', exact: true }).waitFor();
            await page.locator('#markdown-input').fill('# Published Markdown\n\n**bold**\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
            await page.frameLocator('#preview').getByRole('heading', { name: 'Published Markdown' }).waitFor();
            assert.equal(await page.frameLocator('#preview').locator('table').count(), 1);
            assert.equal(await page.frameLocator('#preview').locator('strong').innerText(), 'bold');
            assert.ok(!(await page.locator('#preview').getAttribute('sandbox')).includes('allow-scripts'));
        });
        await check('both editors put mobile document actions behind the same disclosure', async () => {
            for (const [route, control] of [['markdown-editor', '#reset-button'], ['webpage-ide', '#reset-drafts']]) {
                await page.goto(base + '/' + route + '/');
                for (const width of [320, 390]) {
                    await page.setViewportSize({ width, height: 844 });
                    const more = page.locator('#more-actions');
                    assert.ok(await page.locator(control).isHidden());
                    await more.click();
                    assert.equal(await more.getAttribute('aria-expanded'), 'true');
                    assert.ok(await page.locator(control).isVisible());
                    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                    await more.click();
                    if (route === 'markdown-editor') {
                        // Browser accessibility names can differ from DOM label lookups.
                        const session = await page.context().newCDPSession(page);
                        try {
                            const { nodes } = await session.send('Accessibility.getFullAXTree');
                            assert.ok(nodes.some(node => !node.ignored && node.role.value === 'textbox'
                                && node.name?.value === 'Markdown'), 'The mobile editor must have a name');
                        } finally {
                            await session.detach();
                        }
                        const input = await page.locator('#markdown-input').boundingBox();
                        assert.ok(input.y + 80 <= 844, 'Markdown input is visible at ' + width);
                    }
                }
                await page.setViewportSize({ width: 1280, height: 900 });
                assert.ok(await page.locator(control).isVisible());
            }
        });
        await check('Web IDE runs Monaco, scripts and styles inside the sandbox', async () => {
            await page.goto(base + '/webpage-ide/');
            await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            assert.equal(await page.locator('#preview').isVisible(), false);
            await page.locator('#auto-preview').check();
            await page.frameLocator('#preview').getByRole('heading', { name: 'h1要素' }).waitFor();
            assert.equal(await page.locator('#preview').getAttribute('sandbox'), 'allow-scripts allow-forms allow-modals');
            await page.getByRole('button', { name: 'style.css', exact: true }).click();
            await page.evaluate(() => models.css.setValue('body { background: rgb(12, 34, 56); }'));
            await page.waitForTimeout(350);
            const frame = page.frames().find(value => value.parentFrame() === page.mainFrame());
            assert.equal(await frame.locator('body').evaluate(body => getComputedStyle(body).backgroundColor), 'rgb(12, 34, 56)');
        });
        await check('catalog search, categories, history, empty results and reset', async () => {
            await page.goto(base);
            const query = page.locator('#query');
            const visible = page.locator('.tool-card:visible');
            await query.fill('ＭＡＲＫＤＯＷＮ editor');
            assert.equal(await visible.count(), 1);
            await page.locator('#category').selectOption('画像');
            assert.equal(await visible.count(), 0);
            assert.match(await page.locator('#result').innerText(), /ありません/);
            await page.goBack();
            await page.waitForSelector('.tool-card:visible');
            assert.equal(await visible.count(), 1);
            await page.reload();
            assert.equal(await visible.count(), 1);
            await page.locator('#reset').click();
            assert.equal(await visible.count(), catalog.tools.length);
            assert(await query.evaluate(node => node === document.activeElement));
        });
        await check('all tools link to the catalog and their monorepo sources', async () => {
            for (const tool of catalog.tools) {
                await page.goto(base + '/' + tool.slug + '/');
                const nav = page.getByRole('navigation', {name:'共通ナビゲーション'});
                assert.equal(await page.locator('.ui-brand').getAttribute('href'),'https://oz-coden.com/');
                assert.equal(await nav.getByText('Play',{exact:true}).getAttribute('href'),'https://play.oz-coden.com/');
                assert.equal(await nav.getByText('Tools',{exact:true}).evaluate(a => a.href), base + '/');
                assert.equal(await nav.locator('a.oz-source').evaluate(a => a.href),
                    'https://github.com/oz-coden/tools.oz-coden.com/tree/main/tools/' + tool.slug);
            }
        });
        await check('shared themes persist across tools and every page fits desktop and mobile', async () => {
            await page.goto(base);
            const theme = page.getByRole('combobox', { name: '表示テーマ' });
            await theme.selectOption('auto');
            for (const colorScheme of ['dark', 'light']) {
                await page.emulateMedia({ colorScheme });
                await page.waitForFunction(value => document.documentElement.dataset.theme === value, colorScheme);
            }
            await theme.selectOption('dark');
            const routes = ['', ...catalog.tools.map(tool => tool.slug + '/'), 'webpage-ide/recovery.html'];
            for (const width of [1280, 901, 768, 390, 320]) {
                await page.setViewportSize({ width, height: 900 });
                for (const route of routes) {
                    await page.goto(base + '/' + route);
                    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
                    assert.equal(await page.locator('.ui-header').count(), 1);
                    assert.equal(await page.getByRole('navigation', { name: '共通ナビゲーション' }).count(), 1);
                    if (route === 'diff-merge/') await page.locator('#panes .pane').first().waitFor();
                    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, route + ' overflow at ' + width);
                    if (!route) continue;
                    const issues = await page.evaluate(() => {
                        const problems = [];
                        if (!document.querySelector('main .tool-title .tool-icon[aria-hidden="true"]')) problems.push('missing heading');
                        for (const el of document.querySelectorAll('main :is(.ui-button, .file-select, .download-btn, .view-button, .format-toolbar button)')) {
                            if (!el.offsetWidth) continue;
                            if (el.offsetWidth < 44 || el.offsetHeight < 44) problems.push('small control ' + (el.id || el.textContent));
                            if (el.scrollWidth > el.clientWidth + 1) problems.push('clipped ' + (el.id || el.textContent));
                        }
                        for (const grid of document.querySelectorAll('main .tool-grid')) {
                            const [first, second] = Array.from(grid.children, n => n.getBoundingClientRect());
                            if (innerWidth > 900 ? second.left < first.right || second.top !== first.top : second.top < first.bottom) {
                                problems.push('panel order');
                            }
                        }
                        return problems;
                    });
                    assert.deepEqual(issues, [], route + ' at ' + width + ': ' + issues.join(', '));
                }
            }
            await page.goto(base);
            await theme.selectOption('light');
            await mkdir(path.resolve(__dirname, '../test-results'), { recursive: true });
            await page.screenshot({ path: path.resolve(__dirname, '../test-results/index-mobile.png'), fullPage: true });
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(base + '/json-visualizer/');
            await page.screenshot({ path: path.resolve(__dirname, '../test-results/json-desktop.png'), fullPage: true });
        });
        assert.deepEqual(errors, []);
        await context.close();
        console.log(`${count} integration checks passed`);
    } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
