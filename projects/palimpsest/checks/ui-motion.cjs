const { chromium } = require('playwright');
const { blankBook, importRows } = require('./ui-fixture.cjs');
const path = require('node:path'),
  { pathToFileURL } = require('node:url'),
  assert = require('node:assert/strict');
const channel = process.env.BROWSER_CHANNEL || 'chrome';
const viewport = { width: 390, height: 844 };
const record = !!process.env.RECORD_SWALLOWS;
async function run() {
  const browser = await chromium.launch({ channel });
  try {
    const ctx = await browser.newContext({
      isMobile: true,
      hasTouch: true,
      viewport,
      deviceScaleFactor: 2,
      reducedMotion: 'no-preference',
      ...(record ? { recordVideo: { dir: 'capture', size: viewport } } : {}),
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.setDefaultTimeout(4800);
    const q = (selector) => p.locator(selector);
    const center = async (node) => {
      const r = await node.boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    const pause = (ms) => p.waitForTimeout(ms);
    const tap = async (selector) => p.touchscreen.tap(...(await center(q(selector))));
    await p.goto(pathToFileURL(path.resolve(__dirname, '../ui/Palimpsest.html')).href);
    await blankBook(p);
    await importRows(p);
    await pause(1050);
    const cdp = await ctx.newCDPSession(p);
    async function swipe(x, y, dx, dy, steps = 14) {
      const fire = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      await fire('touchStart', [{ x, y }]);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await fire('touchMove', [{ x: x + t * dx, y: y + t * dy - 13 * Math.sin(t * Math.PI) }]);
      }
      await fire('touchEnd', []);
    }
    await swipe(245, 446, -146, -20);
    await pause(1150);
    assert.equal(await q('#now').textContent(), '02');
    console.log('PASS animated touch swipe');
    await tap('#lead');
    await pause(1800);
    assert.equal(await q('#stage').getAttribute('data-view'), 'flock');
    const exposed = () =>
      q('#birds button').evaluateAll((nodes) =>
        nodes.map((node) => {
          const { left, top, width, height } = node.getBoundingClientRect();
          return document.elementFromPoint(left + width * 0.5, top + height * 0.5) === node;
        }),
      );
    const hits = await exposed();
    assert.equal(hits.length, 24);
    assert.ok(hits.every(Boolean), 'overlapping centers ' + hits);
    await swipe(117, 434, 117, 8, 20);
    await pause(1250);
    assert.equal(await q('#stage').getAttribute('data-view'), 'flock');
    console.log('PASS flock with 24 reachable centers and rotation');
    await tap('#theme');
    await pause(1500);
    const bird = q('#birds button').nth(5);
    const name = await bird.getAttribute('aria-label');
    await p.touchscreen.tap(...(await center(bird)));
    await pause(1450);
    assert.equal(await q('#stage').getAttribute('data-view'), 'deck');
    assert.equal(await q('.front h2').textContent(), name);
    console.log('PASS moving bird opens matching card');
    await tap('.front');
    await pause(1000);
    assert.equal(await q('.reader h1').textContent(), name);
    await tap('.dismiss');
    await pause(610);
    await tap('#theme');
    await pause(1080);
    assert.equal(await q('html').getAttribute('data-theme'), 'night');
    console.log('PASS animated reader and both themes');
    if (!record) {
      await tap('[data-go=flock]');
      await pause(720);
      await p.setViewportSize({ width: 844, height: 390 });
      await pause(420);
      await tap('[data-go=deck]');
      await pause(820);
      const [x, y] = await center(q('#lead')),
        card = await q('.front').boundingBox();
      assert.ok(x > card.x + card.width && x < 844 && y > 55 && y < card.y + card.height / 2);
      await tap('#lead');
      await pause(900);
      assert.equal(await q('#stage').getAttribute('data-view'), 'flock');
      console.log('PASS resize while viewing flock, return and tap in landscape');
    }
    assert.deepEqual(errors, []);
    const video = p.video();
    await ctx.close();
    if (record) await video.saveAs('Swallows.webm');
    console.log(channel, browser.version(), 'OK');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
