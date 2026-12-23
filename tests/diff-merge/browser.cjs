const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {chromium} = require('playwright');
const {siteServer} = require('../site-server.cjs');

(async () => {
    const server = siteServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch({executablePath: process.env.BROWSER_EXECUTABLE_PATH});
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
        await page.goto('http://127.0.0.1:' + server.address().port + '/diff-merge/');
        await page.locator('.original textarea').first().focus();
        await page.keyboard.insertText('日本語');
        await page.locator('#editor').evaluate(el => {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['日本語 '], 'example.txt'));
            el.dispatchEvent(new DragEvent('drop', {bubbles:true, dataTransfer, clientX:el.getBoundingClientRect().right - 20}));
        });
        await page.getByText('差分 1 か所').waitFor();
        await page.locator('.char-insert').first().waitFor();
        await page.click('#next');
        const download = page.waitForEvent('download');
        await page.getByLabel('右を保存').click();
        const file = await download;
        assert.equal(file.suggestedFilename(), 'example.txt');
        assert.equal(await readFile(await file.path(), 'utf8'), '日本語 ');
        await page.locator('.modified textarea').first().focus();
        await page.keyboard.press('Control+a');
        await page.keyboard.insertText('日本語');
        await page.getByText('一致しています').waitFor();
        assert.deepEqual(errors, []);
    } finally {
        await browser?.close();
        server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
