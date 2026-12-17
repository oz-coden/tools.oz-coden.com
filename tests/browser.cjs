const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile, mkdir } = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const catalog = require('../catalog.json');
const root = path.resolve(__dirname, '../_site');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
    let file = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (file.endsWith('/')) file += 'index.html';
    file = path.resolve(root, '.' + file);
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try { res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(await readFile(file)); }
    catch (_) { res.writeHead(404).end(); }
});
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
            const { directory, row } = await import('../shared/ui/site.mjs');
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
                    const hub = page.locator('.ui-site-footer a');
                    assert.equal(await hub.count(),1);
                    assert.equal(await hub.innerText(),'ゲームと小ネタ');
                    assert.equal(new URL(await hub.getAttribute('href'),base).pathname,'/errors/');
                    assert.equal(await page.locator('#ice, #freezer').count(),0);
                }
            }
            await page.unroute(base + '/sample-link');
            await page.setViewportSize({width:1280,height:720});
        });
        await check('every game is reachable, solvable and replayable on a narrow screen', async () => {
            const toy = await browser.newPage();
            toy.on('pageerror', error=>errors.push(error.message));
            toy.setDefaultTimeout(3000);
            await toy.setViewportSize({width:320,height:780});
            await toy.clock.install({time:new Date('2026-01-01T00:00:00Z')});
            await toy.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
            await toy.goto(base+'/errors/');
            assert.equal(await toy.locator('script[src*="game.js"]').count(),0);
            const paths = await toy.locator('main a[href^="/errors/"]').evaluateAll(nodes=>nodes.map(n=>n.pathname));
            // Solve the generated boards independently of the build-time generator.
            function solve(layout,id) {
                const n=Math.sqrt(layout.length), goal=layout.indexOf('G');
                const size=layout.replaceAll('#','').length;
                const seen=new Set();
                function search(p) {
                    if (p===goal) return id!==410 || seen.size===size-1 ? [] : null;
                    seen.add(p);
                    const dirs=[-1,-n,n,1];
                    for (const [i,d] of dirs.entries()) {
                        let q=p;
                        do {
                            const t=q+d;
                            if (!layout[t] || layout[t]==='#' || Math.abs(t%n-q%n)>1) break;
                            q=t;
                        } while(id===483);
                        if (seen.has(q)) continue;
                        const rest=search(q);
                        if (rest) return [i,...rest];
                    }
                    if (id===410) seen.delete(p);
                    return null;
                }
                return search(0);
            }
            const solutions = {
                400:[],403:[],404:[],
                410:[],418:[3,5,1,5,3,5],
                429:[],483:[],500:[0,4,7],503:[],504:[]
            };
            assert.deepEqual(paths,Object.keys(solutions).map(k=>'/errors/'+k+'/'));
            for (const path of paths) {
                await toy.goto(base+path);
                const id=Number(path.split('/')[2]);
                const buttons=toy.locator(id===500?'#board button':'#controls button');
                const won=toy.locator('#message[data-win]');
                const press=i=>buttons.nth(i).evaluate(b=>b.click());
                assert(await toy.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
                if (id===400) {
                    for (const letter of 'REQUEST') {
                        await toy.locator('#controls button:enabled').filter({hasText:letter}).first().evaluate(b=>b.click());
                    }
                }
                if ([404,410,483].includes(id)) {
                    const maps=JSON.parse(await toy.locator('#levels').textContent());
                    assert.equal(new Set(maps).size,128);
                    for(const map of maps) {
                        assert(map.includes('#'));
                        assert(solve(map,id),map);
                    }
                    const current=()=>toy.locator('#board span').evaluateAll(cells=>cells.map(c=>
                        c.classList.contains('wall')?'#':c.classList.contains('exit')?'G':'.').join(''));
                    const initial=await current();
                    await toy.locator('#another').evaluate(b=>b.click());
                    const map=await current();
                    assert.notEqual(map,initial);
                    await press(3);
                    await toy.locator('#reset').evaluate(b=>b.click());
                    assert.equal(await current(),map);
                    solutions[id]=solve(map,id);
                }
                for (const i of solutions[id]) await press(i);
                if (id===403) {
                    for(let i=0;i<5 && !await won.count();i++){
                        const [lo,hi]=(await toy.locator('#board').textContent()).match(/\d+/g).map(Number);
                        await toy.locator('#controls input').fill(String(Math.floor((lo+hi)/2)));
                        await toy.locator('#controls input').press('Enter');
                    }
                }
                if(id===429 || id===504){
                    await press(0);
                    if(id===504) {
                        await toy.clock.runFor(1500);
                        assert.match(await toy.locator('#board').innerText(),/^1\./);
                    }
                    for(const delay of id===429?[1200,1200,1200]:[3500]){
                        await toy.clock.runFor(delay);
                        await press(0);
                    }
                }
                if(id===503) {
                    const order=(await toy.locator('#board').innerText()).split(' → ');
                    await press(0);
                    for (const label of order) await buttons.filter({hasText:label}).evaluate(b=>b.click());
                }
                await toy.keyboard.press('Enter');
                assert.match(await toy.locator('#message').innerText(),/^クリア！/,path);
                assert.equal(await won.count(),1,path);
                await toy.locator('#reset').evaluate(b=>b.click());
                assert.equal(await won.count(),0);
                assert(await buttons.first().isEnabled());
                if(id===403){
                    await toy.evaluate(()=>{ Math.random=()=>0.99; });
                    await toy.locator('#reset').evaluate(b=>b.click());
                    for(let i=1;i<=5;i++){
                        await toy.locator('#controls input').fill(String(i));
                        await toy.locator('#controls input').press('Enter');
                    }
                    assert.equal(await toy.locator('#message[data-loss]').count(),1);
                    assert.equal(await toy.locator('#board').innerText(),'鍵の番号 31');
                }
                if(id===504){
                    await press(0);
                    await toy.clock.runFor(2200);
                    assert.match(await toy.locator('#board').innerText(),/^[?]/);
                    await press(0);
                    await toy.keyboard.press('Enter');
                    assert.match(await toy.locator('#message[data-loss]').innerText(),/^失敗/);
                }
            }
            await toy.close();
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
                for (const file of ['LICENSE', 'vendor/ui/LICENSE']) {
                    const response = await page.request.get(base + '/' + route + file);
                    assert.equal(response.status(), 200);
                    assert.match(await response.text(), /Permission is hereby granted/);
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
                assert.equal(await nav.getByText('ツール一覧').evaluate(a => a.href), base + '/');
                assert.equal(await nav.getByText('GitHub').evaluate(a => a.href),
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
            const routes = ['', ...catalog.tools.map(tool => tool.slug + '/')];
            for (const width of [1280, 390, 320]) {
                await page.setViewportSize({ width, height: 900 });
                for (const route of routes) {
                    await page.goto(base + '/' + route);
                    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
                    assert.equal(await page.locator('.ui-header').count(), 1);
                    assert.equal(await page.getByRole('navigation', { name: '共通ナビゲーション' }).count(), 1);
                    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, route + ' overflow at ' + width);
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
