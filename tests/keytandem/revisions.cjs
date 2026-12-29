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
        const download = async (name) => {
            const [d] = await Promise.all([p.waitForEvent('download'), p.click('#download')]);
            assert.equal(d.suggestedFilename(), name);
            return JSON.parse(await readFile(await d.path(), 'utf8'));
        };

        const keys = () => p.locator('#rows code').allTextContents();

        const previous = async (input) => {
            const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#open-previous')]);
            await chooser.setFiles(input);
        };
        await p.click('#update-example');
        assert.match(await p.innerText('#revision-name'), /old.yml.*new.yml/);
        await button('要確認 1').click();
        assert.deepEqual(await keys(), ['game.respawn']);
        assert.match(await p.innerText('.old-value'), /5 seconds/);
        await button('game.respawn 右 編集').click();
        await p.fill('.edit textarea', '10秒後に復活');
        await p.keyboard.press('Control+Enter');
        assert.match(await p.innerText('#rows'), /10秒後/);
        await p.click('#sync');
        assert.match(await p.innerText('#op-body'), /改名候補が 1 件/);
        await p.click('#op-cancel');
        await button('改名候補 1').click();
        assert.deepEqual(await keys(), ['game.exit']);
        await button('訳を引き継ぐ').click();
        assert.match(await p.innerText('#op-body'), /game.quit → game.exit/);
        await p.click('#op-cancel');
        await button('訳を引き継ぐ').click();
        await p.click('#op-apply');
        assert.deepEqual(await keys(), []);
        await p.click('#undo');
        assert.deepEqual(await keys(), ['game.exit']);
        await p.click('#redo');
        await button('原文の差分 4').click();
        assert.equal((await keys()).length, 4);
        assert.equal(await button('game.exit 右 編集').innerText(), '終了');
        await button('右の保存・変換').click();
        await p.selectOption('#format', 'json');
        assert.deepEqual(await download('ja.json'), {
            game: { respawn: '10秒後に復活', exit: '終了', start: '開始' },
        });
        p.once('dialog', (d) => d.accept());
        await p.click('#reset');
        await p.setViewportSize({ width: 320, height: 800 });
        await load(file('translation.json', { 'a.old': '終了' }), file('current.json', { 'a.new': 'Exit' }));
        await button('基準にする').click();
        await previous(file('old.json', { 'a.old': 'Exit', deleted: 'Gone' }));
        await button('改名候補 1').click();
        assert.deepEqual(await keys(), ['["a.new"]']);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await previous({ ...file('bad.json', {}), buffer: Buffer.from('{') });
        await p.locator('#message').filter({ hasText: '読み込めませんでした' }).waitFor();
        assert.match(await p.innerText('#revision-name'), /old.json.*右/);
        await button('訳を引き継ぐ').click();
        await p.click('#op-apply');
        await button('左の保存・変換').click();
        assert.deepEqual(await download('translation.json'), { 'a.new': '終了' });
        await button('基準にする').click();
        assert.ok(await p.isHidden('#revision'));
        assert.equal(await p.inputValue('#filter'), 'all');
        await previous(file('another.json', {}));
        await p.locator('#revision-name').filter({ hasText: 'another.json' }).waitFor();
        await p.click('#close-previous');
        assert.ok(await p.isHidden('#revision'));
        assert.deepEqual(errors, []);
        console.log('PASS KeyTandem reviews old sources, carries translations and resets stale comparisons');
    } finally {
        await browser?.close();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
