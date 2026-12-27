'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { siteServer } = require('../site-server.cjs');

async function testIrodori() {
    const server = siteServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    let browser;
    try {
        browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
            args: ['--disable-dev-shm-usage', '--no-sandbox'] });
        const page = await browser.newPage({ viewport: {width: 390, height: 840} });
        page.setDefaultTimeout(15000);
        page.setDefaultNavigationTimeout(45000);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (/content security policy/i.test(m.text())) errors.push(m.text()); });
        await page.route('**/*', route => {
            const request = route.request();
            if (new URL(request.url()).origin !== base || request.method() !== 'GET') {
                errors.push(request.method() + ' ' + request.url());
                return route.abort();
            }
            return route.continue();
        });
        await page.goto(base + '/irodori/');
        const q = selector => page.locator(selector);
        const click = selector => q(selector).click();
        const act = action => click('[data-action="' + action + '"]');
        const prompt = () => q('#prompt').textContent();
        const press = k => page.keyboard.press(k);
        const storage = () => page.evaluate(() => JSON.stringify([localStorage,sessionStorage,document.cookie]));
        const initial = await storage();
        await click('[data-start=joint]');
        await press('3');
        const before = await prompt();
        await q('select[data-oz-theme]').focus();
        await press('1');
        assert.equal(await prompt(),before);
        await click('#noteLink');
        await q('#research').waitFor();
        await press('5');
        await click('#testLink');
        await q('#prompt').waitFor();
        assert.equal(await prompt(),before);
        await act('back');
        assert.equal(await q('.answer.old').getAttribute('data-value'),'2');
        await act('quit');
        await click('#modal [data-action=reset]');

        // Synthetic inputs exercise no candidate, one candidate, and multiple candidates.
        for (const [mode, seq, pick, pairs] of [
            ['joint','233323233233333232223323','preview',0],
            ['joint','200552315502310323043025253033054255','all',3],
            ['short','23332323323','first',1],
            ['short','23233233223323333223','manual',1]
        ]) {
            await click('[data-start=' + mode + ']');
            await page.evaluate(seq => {
                for (const n of seq) document.querySelector('#run [data-value="' + n + '"]').click();
            },seq);
            assert.equal(await q('#run .choice').count(),1);
            assert.equal(await q('.scoreLine,.pairCard,.outcome').count(),0);
            if (pick==='manual') await q('#pair').selectOption('6');
            await click('[data-pick=' + pick + ']');
            await page.evaluate(() => {
                let n=0;
                while(document.querySelector('#run .answer')){
                    document.querySelector('#run [data-value="' + (n%6) + '"]').click();
                    if (++n>18) throw Error('Too many follow-up questions');
                }
            });
            assert.equal(await q('#run.done').count(),1);
            assert.equal(await q('#run .scoreLine').count(),mode==='joint' ? 5 : 0);
            assert.equal(await q('#run .pairCard').count(),pairs);
            assert.ok(await page.evaluate(() => document.body.scrollWidth<=innerWidth));
            await click('#run [data-action=reset]');
            assert.equal(await q('#run').innerHTML(),'');
        }
        await click('[data-start=solo]');
        assert.equal(await q('#run [data-theme]').count(),8);
        await click('#run [data-theme="2"]');
        for (const k of ['m','4','3']) await press(k);
        await act('more');
        await press('2');
        const predicted = await q('.themeBar strong').innerText();
        await act('check-theme');
        await press('3');
        await press('1');
        assert.equal(await q('.themeBar strong').first().innerText(),predicted);
        assert.equal(await q('.actual').count(),1);
        assert.equal(await storage(),initial);
        await page.reload();
        await q('#home').waitFor();
        await act('trial-home');
        for (const k of ['5','1','2','6']) await press(k);
        assert.equal(await q('.direction').count(),2);
        assert.equal(await storage(),initial);
        assert.deepEqual(errors,[]);
        console.log('PASS Irodori integration, scoring, optional checks, research, storage and reset');
    } finally {
        if (browser) await browser.close();
        server.close();
    }
}
testIrodori().catch(error => { console.error(error); process.exitCode=1; });
