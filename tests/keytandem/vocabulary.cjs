const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');
const { siteServer } = require('../site-server.cjs');
const server = siteServer();
const file = (name, object) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(object)),
});
(async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser;
    try {
        const exe = process.env.BROWSER_EXECUTABLE_PATH;
        browser = await chromium.launch(
            exe ? { executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {},
        );
        const p = await browser.newPage();
        p.setDefaultTimeout(15000);
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto('http://127.0.0.1:' + server.address().port + '/keytandem/');
        const button = (name) => p.getByRole('button', { name, exact: true });
        const load = async (...files) => {
            await p.locator('#files input[type=file]').first().setInputFiles(files);
            for (const [i, file] of files.entries())
                await p.locator('.filename').nth(i).filter({ hasText: file.name }).waitFor();
        };
        const keys = () => p.locator('#rows code').allTextContents();

        const open = async (content) => {
            const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#load-project')]);
            await chooser.setFiles(file('work.keytandem', content));
            await p.locator('#project-note').filter({ hasText: '再開' }).waitFor();
        };
        await load(
            file('source.json', {
                first: 'Iron Ingot',
                second: 'Iron Ingot',
                third: 'Iron Ingot',
                more: 'Use Iron Ingot',
                other: 'Ironwood',
            }),
            file('target.json', { first: '鉄の延べ棒', second: '鉄インゴット', more: '使う', other: '木' }),
        );
        await p.selectOption('#filter', 'inconsistent');
        assert.deepEqual(await keys(), ['first', 'second']);
        await p.setViewportSize({ width: 320, height: 800 });
        await p.click('#glossary');
        await p.fill('#term-list textarea:first-child', 'Iron Ingot');
        await p.fill('#term-list textarea:nth-child(2)', '鉄インゴット');
        await p.click('#term-add');
        await p.locator('#term-list textarea').nth(2).fill('Iron Ingot');
        await p.locator('#term-list textarea').nth(3).fill('鉄');
        await p.click('#term-save');
        assert.match(await p.innerText('#term-error'), /同じ原語/);
        await p.locator('#term-list button').last().click();
        assert.ok(
            await p.evaluate(
                () =>
                    document.querySelector('#terms').scrollWidth <=
                    document.querySelector('#terms').clientWidth + 1,
            ),
        );
        const [out] = await Promise.all([p.waitForEvent('download'), p.click('#term-export')]);
        assert.deepEqual(JSON.parse(await readFile(await out.path(), 'utf8')), {
            'Iron Ingot': '鉄インゴット',
        });
        await p.click('#term-save');
        await p.selectOption('#filter', 'glossary');
        assert.deepEqual(await keys(), ['first', 'more']);
        await button('first 右 編集').click();
        await p.locator('.kt-choices button').filter({ hasText: 'second' }).click();
        assert.equal(await p.inputValue('.edit textarea'), '鉄インゴット');
        await button('確定').click();
        assert.deepEqual(await keys(), ['more']);
        await button('more 右 編集').click();
        await p.fill('.edit textarea', 'を使う');
        await p.locator('.edit textarea').evaluate((e) => e.setSelectionRange(0, 0));
        await p.locator('.kt-choices button').first().click();
        assert.equal(await p.inputValue('.edit textarea'), '鉄インゴットを使う');
        await button('確定').click();
        assert.deepEqual(await keys(), []);
        await p.selectOption('#filter', 'inconsistent');
        assert.deepEqual(await keys(), []);
        await p.selectOption('#filter', 'progress-untranslated');
        await button('third 右 追加').click();
        const choice = p.locator('.kt-choices button').filter({ hasText: 'ほか1件' });
        await choice.click();
        await button('確定').click();
        assert.deepEqual(await keys(), []);
        await p.click('#undo');
        assert.deepEqual(await keys(), ['third']);
        await p.click('#redo');
        await p.click('#save-project');
        const [d] = await Promise.all([p.waitForEvent('download'), p.click('#op-apply')]);
        const saved = JSON.parse(await readFile(await d.path(), 'utf8'));
        assert.deepEqual(saved.glossary, [['Iron Ingot', '鉄インゴット']]);
        await p.click('#reset');
        await open(saved);
        assert.match(await p.innerText('#glossary'), /1/);
        await p.click('#reset');
        delete saved.glossary;
        delete saved.rules.inconsistent;
        delete saved.rules.glossary;
        await open(saved);
        assert.equal(await p.innerText('#glossary'), '用語集');
        await p.click('#glossary');
        await p.setInputFiles('#term-file', file('bad.json', { a: 4 }));
        await p.locator('#term-error').filter({ hasText: '読み込めません' }).waitFor();
        await p.setInputFiles('#term-file', file('terms.json', { 'Iron Ingot': 'アイアン' }));
        await p.waitForFunction(() => document.querySelector('#term-list textarea').value === 'Iron Ingot');
        await p.click('#term-save');
        await p.selectOption('#filter', 'glossary');
        assert.equal((await keys()).length, 4);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        console.log('PASS translation memory, glossary, filters, saved projects and legacy settings');
    } finally {
        await browser?.close();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
