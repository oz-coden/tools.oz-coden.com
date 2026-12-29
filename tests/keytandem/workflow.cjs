const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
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
            await chooser.setFiles({
                name: 'work.keytandem',
                buffer: Buffer.from(JSON.stringify(content)),
                mimeType: 'application/json',
            });
        };
        const progress = () => p.innerText('#progress');
        await p.click('#update-example');
        assert.match(await progress(), /25.0%/);
        await button('要確認 1').click();
        await button('game.respawn 右 編集').click();
        await p.fill('.edit textarea', '10秒後に復活');
        await button('確定').click();
        await button('確認済みにする').click();
        assert.deepEqual(await keys(), []);
        assert.match(await progress(), /50.0%/);
        await p.click('#undo');
        assert.deepEqual(await keys(), ['game.respawn']);
        await p.click('#redo');
        await button('確認済み 1').click();
        await p.fill('#query-key', 'respawn');
        await p.click('#settings');
        await p.locator('#rule-fields select').first().selectOption('warn');
        await p.click('#done');
        await p.click('#save-project');
        await p.fill('#op-name', 'draft');
        const [file1] = await Promise.all([p.waitForEvent('download'), p.click('#op-apply')]);
        assert.equal(file1.suggestedFilename(), 'draft.keytandem');
        const state = JSON.parse(await readFile(await file1.path(), 'utf8'));
        assert.equal(state.confirmed.length, 1);
        assert.equal(state.rules.missing, 'warn');
        await p.click('#reset');
        await open(state);
        await p.locator('#project-note').filter({ hasText: '再開' }).waitFor();
        assert.equal(await p.inputValue('#filter'), 'confirmed');
        assert.equal(await p.inputValue('#query-key'), 'respawn');
        assert.equal(await button('game.respawn 右 編集').innerText(), '10秒後に復活');
        assert.ok(await p.isDisabled('#undo'));
        await open({ ...state, version: 999 });
        await p.locator('#message').filter({ hasText: '開けません' }).waitFor();
        assert.equal(await button('game.respawn 右 編集').innerText(), '10秒後に復活');
        await button('game.respawn 右 編集').click();
        await p.fill('.edit textarea', '9秒後に復活');
        await button('確定').click();
        assert.deepEqual(await keys(), []);
        await button('要確認 1').click();
        assert.match(await p.innerText('#rows'), /数値の不一致/);
        await p.click('#undo');
        await button('確認済み 1').click();
        assert.equal(await button('game.respawn 右 編集').innerText(), '10秒後に復活');
        await p.click('#reset');
        await p.setViewportSize({ width: 320, height: 800 });
        const lang = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
        await load(
            lang('en.lang', 'one=§aFirst§r\ntwo=Second\nthree=Third'),
            lang('ja.lang', '# foo\r\none=foo1\r\ntwo=　\r\n'),
        );
        assert.match(await progress(), /未翻訳 2/);
        assert.match(await p.innerText('#rows'), /装飾コードの不一致/);
        await button('two 右 編集').click();
        await p.fill('.edit textarea', 'foo2');
        await button('確定して次へ').click();
        assert.equal(await p.getAttribute('.edit textarea', 'aria-label'), 'three の値');
        await p.fill('.edit textarea', 'foo3');
        await p.keyboard.press('Control+Shift+Enter');
        assert.match(await progress(), /100.0%/);
        await p.selectOption('#filter', 'all');
        await p.click('#replace');
        await p.selectOption('#op-mode', 'regex');
        await p.fill('#op-find', '[');
        await p.click('#op-preview');
        await p.locator('#op-error').filter({ hasText: '正規表現' }).waitFor();
        assert.ok(await p.isDisabled('#op-apply'));
        await p.fill('#op-find', 'foo(\\d)');
        await p.fill('#op-replacement', '用語$1');
        const [worker] = await Promise.all([p.waitForEvent('worker'), p.click('#op-preview')]);
        const script = await readFile(require.resolve('../../_site/keytandem/replace-worker.js'));
        const hash = createHash('sha256').update(script).digest('hex').slice(0, 12);
        assert.equal(worker.url(), new URL('replace-worker.js?v=' + hash, p.url()).href);
        await p.locator('.replacement-list ins').first().waitFor();
        assert.equal(await p.locator('.replacement-list ins').count(), 3);
        await p.fill('#op-replacement', '訳$1');
        assert.ok(await p.isDisabled('#op-apply'));
        await p.click('#op-preview');
        await p.click('#op-apply');
        assert.equal(await button('two 右 編集').innerText(), '訳2');
        await p.click('#undo');
        assert.equal(await button('two 右 編集').innerText(), 'foo2');
        await p.click('#redo');
        await button('右の保存・変換').click();
        const [d] = await Promise.all([p.waitForEvent('download'), p.click('#download')]);
        assert.equal(await readFile(await d.path(), 'utf8'), '# foo\r\none=訳1\r\ntwo=訳2\r\nthree=訳3\r\n');
        await load(
            file('many.json', Object.fromEntries(Array.from({ length: 63 }, (_, i) => ['k' + i, 'Text']))),
            file('empty.json', {}),
        );
        await button('k59 右 追加').click();
        await p.fill('.edit textarea', '59');
        await p.keyboard.press('Control+Shift+Enter');
        assert.equal(await p.getAttribute('.edit textarea', 'aria-label'), 'k60 の値');
        await p.keyboard.press('Escape');
        await button('次へ').click();
        await button('k62 右 追加').click();
        await p.fill('.edit textarea', '62');
        await button('確定して次へ').click();
        assert.equal(await p.getAttribute('.edit textarea', 'aria-label'), 'k0 の値');
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        console.log('PASS project, progress, review, continuous editing, lang and replacement worker');
    } finally {
        await browser?.close();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
