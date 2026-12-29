const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');
const { siteServer } = require('../site-server.cjs');
const server = siteServer();
const fixture = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch(
            process.env.BROWSER_EXECUTABLE_PATH
                ? {
                      executablePath: process.env.BROWSER_EXECUTABLE_PATH,
                      args: ['--no-sandbox', '--disable-dev-shm-usage'],
                  }
                : {},
        );
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        const errors = [],
            requests = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const button = (name) => page.getByRole('button', { name, exact: true });
        const keys = () => page.locator('#rows code').allTextContents();
        const load = async (...files) => page.locator('#files input[type=file]').first().setInputFiles(files);
        const download = async (name) => {
            const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
            assert.equal(file.suggestedFilename(), name);
            return readFile(await file.path(), 'utf8');
        };
        await page.goto('http://127.0.0.1:' + server.address().port + '/keytandem/');
        const guide = page.locator('details.guide');
        await guide.locator('summary').click();
        for (const name of ['core', 'cli']) {
            const link = guide.getByRole('link', { name: name === 'core' ? 'Core（npm）' : 'CLI（npm）', exact: true });
            assert.ok(await link.isVisible());
            assert.equal(await link.getAttribute('href'), 'https://www.npmjs.com/package/@keytandem/' + name);
        }
        await guide.locator('summary').click();
        page.on('request', (r) => {
            if (/^https?:/.test(r.url())) requests.push(r.url());
        });
        await button('警告 1').click();
        assert.deepEqual(await keys(), ['messages.welcome']);
        assert.equal(await page.innerText('.argument-diff'), '不足 {player}');
        await button('基準にする').click();
        assert.equal(await page.innerText('.argument-diff'), '余分 {player}');
        await button('基準にする').click();
        await button('警告 1').click();
        await page.fill('#query-key', '設定を保存');
        assert.deepEqual(await keys(), ['messages.saved']);
        assert.equal(await page.innerText('#severity .warn'), '警告 0');
        await page.fill('#query-key', 'normal');
        assert.deepEqual(await keys(), ['data.mode']);
        await page.fill('#query-key', '');
        const initial = await keys();
        assert.deepEqual(initial, [
            'data.mode',
            'data.start',
            'data.stop',
            'data.reload',
            'messages.welcome',
            'messages.saved',
        ]);
        await button('基準にする').click();
        assert.deepEqual(await keys(), initial);
        await page.selectOption('#filter', 'missing');
        assert.deepEqual(await keys(), ['data.reload']);
        await button('基準にする').click();
        await button('data.stop 右 追加').click();
        assert.ok(await page.isDisabled('#severity .warn'));
        await page.fill('.edit textarea', '停止');
        assert.deepEqual(await keys(), ['data.stop']);
        await page.keyboard.press('Escape');
        await button('data.stop 右 追加').click();
        await page.fill('.edit textarea', '停止');
        await button('確定').click();
        assert.deepEqual(await keys(), []);
        page.once('dialog', (dialog) => dialog.dismiss());
        await page.click('#reset');
        assert.match(await page.innerText('#files'), /未保存/);
        await page.click('#undo');
        assert.deepEqual(await keys(), ['data.stop']);
        await page.click('#redo');
        await button('右の保存・変換').click();
        assert.match(await page.textContent('#changes'), /data\.stop.*停止/s);
        await page.selectOption('#format', 'properties');
        assert.ok(await page.isDisabled('#download'));
        await page.selectOption('#format', 'json');
        const json = JSON.parse(await download('ja_jp.json'));
        assert.deepEqual(Object.keys(json.data), ['start', 'mode', 'reload', 'stop']);
        assert.equal(json.data.stop, '停止');
        assert.match(await page.innerText('#files'), /未保存/);
        await button('右の保存・変換').click();
        const yaml = await download('ja_jp.yml');
        assert.match(yaml, /stop: .*停止/);
        assert.doesNotMatch(await page.innerText('#files'), /未保存/);
        await page.click('#settings');
        await page.locator('#rule-fields select').first().selectOption('off');
        await page.click('#done');
        await page.click('#undo');
        assert.deepEqual(await keys(), ['data.stop']);
        assert.equal(await page.locator('#rows .label').count(), 0);
        await page.click('#redo');
        await page.selectOption('#preset', 'config');
        await load(
            fixture('one.json', '{"a.b":"<img>","a":{"b":null}}'),
            fixture('two.toml', '"a.b" = "ok"\n[a]\nb = 4\n'),
        );
        await page.getByText('one.json', { exact: false }).first().waitFor();
        assert.deepEqual(await keys(), ['["a.b"]', 'a.b']);
        assert.equal(await page.locator('#rows img').count(), 0);
        await button('左の保存・変換').click();
        await page.selectOption('#format', 'toml');
        assert.ok(await page.isDisabled('#download'));
        assert.match(await page.innerText('#preview'), /null/);
        await page.click('#cancel');
        await page.selectOption('#filter', 'type');
        assert.deepEqual(await keys(), ['a.b']);
        await button('a.b 右 編集').click();
        await page.fill('.edit textarea', '1.0000000000000001');
        await button('確定').click();
        assert.ok(await page.innerText('.problem'));
        await page.fill('.edit textarea', '7');
        await page.keyboard.press('Control+Enter');
        await button('右の保存・変換').click();
        assert.match(await download('two.toml'), /b = 7/);
        await page.click('#reset');
        await load(fixture('single.properties', '# original\r\na.b=one\r\n'));
        await button('["a.b"] 左 編集').click();
        await page.fill('.edit textarea', '変更');
        await button('確定').click();
        await load(fixture('bad.json', '{'));
        await page.locator('#message').filter({ hasText: '読み込めませんでした' }).waitFor();
        assert.match(await page.innerText('#rows'), /変更/);
        await button('左の保存・変換').click();
        assert.equal(await download('single.properties'), '# original\r\na.b=変更\r\n');
        // Opening a second file must not erase edits or history for the first.
        const rightFile = (name, text) =>
            page.locator('#files input[type=file]').last().setInputFiles(fixture(name, text));
        await rightFile('other.json', '{"a.b":"Hello"}');
        await page.locator('.filename').filter({ hasText: 'other.json' }).waitFor();
        assert.ok(await page.isEnabled('#undo'), 'left file retains its undo stack');
        await page.click('#undo');
        assert.equal(await button('["a.b"] 左 編集').innerText(), 'one');
        await rightFile('new.json', '{"a.b":"World"}');
        await page.locator('.filename').filter({ hasText: 'new.json' }).waitFor();
        await page.click('#redo');
        assert.equal(await button('["a.b"] 左 編集').innerText(), '変更');
        assert.equal(await button('["a.b"] 右 編集').innerText(), 'World');
        await rightFile('json', '{"invalid":1}');
        await page.locator('#message').filter({ hasText: '拡張子' }).waitFor();
        assert.equal(await button('["a.b"] 右 編集').innerText(), 'World');
        await rightFile('labels.yaml', 'labels: !!set {first,second}');
        await page.locator('#message').filter({ hasText: 'Unsupported YAML' }).waitFor();
        assert.equal(await button('["a.b"] 右 編集').innerText(), 'World');
        await page.click('#reset');
        await page.setViewportSize({ width: 320, height: 780 });
        await load(
            fixture(
                'many.json',
                JSON.stringify(
                    Object.fromEntries(Array.from({ length: 61 }, (_, i) => ['key' + i, 'long'.repeat(100)])),
                ),
            ),
        );
        await page.locator('.entry').nth(20).scrollIntoViewIfNeeded();
        assert.ok(await page.locator('#names').evaluate((n) => Math.abs(n.getBoundingClientRect().top) < 1));
        await button('次へ').click();
        assert.deepEqual(await keys(), ['key60']);
        await page.fill('#query-key', 'key33');
        assert.deepEqual(await keys(), ['key33']);
        const cells = await page
            .locator('.cell')
            .evaluateAll((nodes) => nodes.map((n) => [n.offsetTop, n.offsetHeight]));
        assert.deepEqual(cells[0], cells[1]);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        assert.deepEqual(requests, []);
        console.log('PASS KeyTandem compares, edits, checks, converts and downloads locally');
    } finally {
        await browser?.close();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
