const { chromium } = require('playwright');
const { archive, blankBook, importRows, upload } = require('./ui-fixture.cjs');
const path = require('node:path'),
  { pathToFileURL } = require('node:url'),
  assert = require('node:assert/strict');
const file = pathToFileURL(path.resolve(__dirname, '../ui/Palimpsest.html')).href;
async function test(channel) {
  const browser = await chromium.launch({ channel });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(3300);
    const errs = [],
      net = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('request', (r) => {
      if (r.url().startsWith('http')) net.push(r.url());
    });
    const q = (s) => p.locator(s),
      ck = (s) => q(s).click(),
      wait = (s) => q(s).waitFor(),
      body = async (s) => (await q(s).textContent()).trim();
    const ready = async () => {
      await wait('.front');
      await p.waitForTimeout(120);
    };
    await p.goto(file);
    await blankBook(p);
    await ck('#book');
    await ck('#demo');
    await q('#modal').waitFor({ state: 'hidden' });
    await blankBook(p, '练习本');
    await importRows(p);
    await ready();
    assert.equal(await body('#total'), '24');
    assert.equal(await body('.front h2'), 'R-01');
    const loc = await q('.front').boundingBox();
    const center = [loc.x + loc.width / 2, loc.y + loc.height / 2];
    await p.mouse.move(...center);
    await p.mouse.down();
    await p.mouse.move(center[0] - 164, center[1] + 3, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(80);
    assert.equal(await body('#now'), '02');
    await p.keyboard.press('ArrowLeft');
    assert.equal(await body('#now'), '01');
    console.log('PASS drag and keyboard');
    await ck('[data-go=flock]');
    await wait('#birds button:first-child');
    await p.waitForTimeout(110);
    const bird = q('#birds button').nth(5);
    const name = await bird.getAttribute('aria-label');
    await bird.click();
    assert.equal(await body('.front h2'), name);
    console.log('PASS choose a named memory from flock');
    await ck('#search');
    await q('#q').fill('R-09');
    assert.equal(await q('.row').count(), 1);
    assert.equal(await body('.row strong'), 'R-09');
    await ck('.row');
    await wait('.reader');
    await ck('#backdeck');
    await q('#modal').waitFor({ state: 'hidden' });
    console.log('PASS indexed search and read');
    await ck('#book');
    await ck('#mine');
    await q('#modal').waitFor({ state: 'hidden' });
    await blankBook(p);
    await ck('#first');
    await q('#title').fill('A-01');
    await q('#body').fill('<a onclick="x">A-01</a>');
    await q('#labels').fill('T-0，T-1');
    await ck('#draft [type=submit]');
    await ready();
    assert.equal(await body('.front h2'), 'A-01');
    assert.equal(await q('.front a').count(), 0);
    await p.reload();
    await ready();
    assert.equal(await body('#total'), '01');
    assert.equal(await body('#book span'), '我的手记');
    console.log('PASS separate, initially empty books and local persistence');
    await ck('#archive');
    const download = p.waitForEvent('download');
    await ck('#savefile');
    const data = JSON.parse(require('fs').readFileSync(await (await download).path(), 'utf8'));
    assert.equal(data.records.length, 1);
    assert.equal(data.records[0].body, '<a onclick="x">A-01</a>');
    await ck('.front');
    await ck('#edit');
    await q('#title').fill('A-02');
    await ck('#draft [type=submit]');
    await ready();
    assert.equal(await body('.front h2'), 'A-02');
    console.log('PASS edit and v1 export');
    await ck('#archive');
    await upload(p, { oops: 1 });
    await wait('.error:not(:empty)');
    assert.equal(await body('.front h2'), 'A-02');
    await upload(p, data);
    await wait('#confirmPlan');
    const before = p.waitForEvent('download');
    await ck('#saveCurrent');
    const beforeData = JSON.parse(require('node:fs').readFileSync(await (await before).path(), 'utf8'));
    assert.equal(beforeData.records[0].title, 'A-02');
    await ck('#cancelPlan');
    assert.equal(await body('.front h2'), 'A-02');
    await upload(p, data);
    await ck('#confirmPlan');
    await ready();
    assert.equal(await body('.front h2'), 'A-01');
    await ck('#archive');
    await ck('#restore');
    const backup = p.waitForEvent('download');
    await ck('#downloadcopy');
    const copy = JSON.parse(require('node:fs').readFileSync(await (await backup).path(), 'utf8'));
    assert.deepEqual(copy.records, beforeData.records);
    await ck('#confirmPlan');
    await ready();
    assert.equal(await body('.front h2'), 'A-02');
    console.log('PASS bad import, cancellation, confirmation and restore');
    await ck('#archive');
    await upload(p, { ...data, records: [] });
    await wait('#clear');
    assert.ok(await q('#confirmPlan').isDisabled());
    await ck('#cancelPlan');
    await ck('.dismiss');
    await ck('.front');
    await ck('#del');
    await ck('#remove');
    await wait('#empty');
    await ck('#book');
    await ck('#demo');
    await ready();
    assert.equal(await body('#total'), '24');
    console.log('PASS empty import guard and single delete');
    await ck('#theme');
    await p.reload();
    await ready();
    assert.equal(await q('html').getAttribute('data-theme'), 'day');
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [1280, 720],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(130);
      const c = await q('.front').boundingBox(),
        nav = await q('nav').boundingBox(),
        pager = await q('#pager').boundingBox();
      assert.ok(c.y > nav.y + nav.height && c.y + c.height < pager.y, 'layout ' + w + 'x' + h);
    }
    console.log('PASS sizes, theme and reload');
    await importRows(p, archive(33));
    await ready();
    await ck('[data-go=flock]');
    assert.equal(await q('#birds button').count(), 32);
    await p.keyboard.press('ArrowRight');
    assert.equal(await q('#birds button').count(), 1);
    assert.equal(await q('#birds button').getAttribute('aria-label'), 'R-33');
    await p.keyboard.press('ArrowRight');
    assert.equal(await q('#birds button').count(), 32);
    await ck('[data-go=index]');
    await q('#types').selectOption('event');
    assert.equal(await q('.row').count(), 1);
    await q('.chip').filter({ hasText: 'T-1' }).click();
    assert.equal(await q('.row').count(), 0);
    await q('.chip').filter({ hasText: 'T-0' }).click();
    assert.equal(await body('.row strong'), 'R-33');
    console.log('PASS final flock page and combined type and tag filters');
    await ck('#write');
    await q('#title').fill('R-34');
    await p.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        if (args[1] === 'readonly') {
          IDBDatabase.prototype.transaction = original;
          throw Error('synthetic post-commit snapshot error');
        }
        return original.apply(this, args);
      };
    });
    await ck('#draft [type=submit]');
    await wait('#committedMessage');
    assert.equal(await q('#draft').count(), 0);
    await ck('#reload');
    await ready();
    assert.equal(await body('#total'), '34');
    console.log('PASS failed post-commit reread is distinct from a failed save');
    assert.deepEqual(net, []);
    assert.deepEqual(errs, []);
    console.log(channel, browser.version(), 'PASS no page errors, no external requests');
  } finally {
    await browser.close();
  }
}
(async () => {
  await test(process.env.BROWSER_CHANNEL || 'chrome');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
