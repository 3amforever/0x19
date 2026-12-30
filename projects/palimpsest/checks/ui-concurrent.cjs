const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { archive, blankBook, importRows } = require('./ui-fixture.cjs');

const file = pathToFileURL(path.join(__dirname, '../ui/Palimpsest.html')).href;
const channel = process.env.BROWSER_CHANNEL || 'chrome';
const closed = (page) => page.locator('#modal').waitFor({ state: 'hidden' });
const save = (page) => page.click('#draft [type=submit]');

// Hold delivery of one completed read, without keeping an IndexedDB lock open.
// Other tabs continue using the real database and can commit while this tab waits.
function holdNextRead() {
  const original = IDBDatabase.prototype.transaction;
  const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = original.apply(this, args);
    if (tx.mode !== 'readonly' || !tx.objectStoreNames.contains('records')) return tx;
    IDBDatabase.prototype.transaction = original;
    Object.defineProperty(tx, 'oncomplete', {
      set(callback) {
        complete.set.call(tx, (event) => {
          window.resumeSnapshot = () => {
            delete window.resumeSnapshot;
            callback.call(tx, event);
          };
        });
      },
    });
    return tx;
  };
}
const held = (page) => page.waitForFunction(() => typeof window.resumeSnapshot === 'function');
const resume = (page) => page.evaluate(() => window.resumeSnapshot());

async function exportedRows(page) {
  await page.click('#archive');
  const downloading = page.waitForEvent('download');
  await page.click('#savefile');
  const download = await downloading;
  await closed(page);
  return JSON.parse(fs.readFileSync(await download.path(), 'utf8')).records;
}

async function concurrentOpen(context) {
  const slow = await context.newPage();
  await slow.addInitScript(holdNextRead);
  await slow.goto(file);
  await held(slow);
  const fast = await context.newPage();
  await fast.goto(file);
  await blankBook(fast);
  const imported = archive(1);
  await importRows(fast, imported);
  await resume(slow);
  // A delayed initial snapshot may still display the empty state. Export must
  // read the committed contents without populating or replacing either book.
  await slow.waitForSelector('#empty:visible, .front:visible');
  assert.deepEqual(await exportedRows(slow), imported.records);
  assert.deepEqual(await exportedRows(fast), imported.records);
  await slow.close();
  console.log('PASS delayed initial snapshot preserves a concurrent import');
  return fast;
}

async function switchBooks(page) {
  await page.evaluate(holdNextRead);
  await page.click('#book');
  await page.click('#demo');
  await held(page);
  await page.keyboard.press('Escape');
  // Real pointer and hotkey input, including when the button is disabled or inert.
  const box = await page.locator('#write').boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press('n');
  assert.equal(await page.locator('#draft').count(), 0);
  await resume(page);
  await closed(page);
  await blankBook(page, '练习本');
  await page.click('#book');
  await page.click('#mine');
  await closed(page);
  await page.waitForSelector('.front');
  assert.equal(await page.textContent('#book span'), '我的手记');
  assert.equal(await page.textContent('.front h2'), 'R-01');
  console.log('PASS no editor opens during a delayed book switch');
}

async function preserveText(page) {
  const data = archive(1);
  const row = {
    ...data.records[0],
    type: 'memory',
    title: 'R-01\nR-02',
    body: 'A\r\nB\r\n',
    occurredAt: '2026-01-01T04:05:06.789Z',
    attachmentIds: ['ref'],
  };
  await importRows(page, { ...data, records: [row] });
  await page.click('.front');
  await page.click('#edit');
  await page.fill('#labels', 'T-2');
  await save(page);
  await closed(page);
  const rows = await exportedRows(page);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { ...row, tags: ['T-2'], updatedAt: rows[0].updatedAt });
  console.log('PASS tag-only edits preserve multiline titles, CRLF, milliseconds and references');
}

async function conflictingEdits(context, first) {
  const second = await context.newPage();
  await second.goto(file);
  for (const page of [first, second]) {
    await page.click('.front');
    await page.click('#edit');
  }
  await second.fill('#body', 'B-02');
  await first.fill('#body', 'B-01');
  await save(first);
  await closed(first);
  await save(second);
  await second.waitForSelector('#content .error:not(:empty)');
  assert.match(await second.textContent('#content .error'), /另一页|冲突|更新|刷新|版本/);
  assert.equal(await second.inputValue('#body'), 'B-02');
  assert.equal((await exportedRows(first))[0].body, 'B-01');
  console.log('PASS stale edit keeps its draft and cannot replace the committed text');
}

async function run() {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce', acceptDownloads: true });
    context.setDefaultTimeout(7000);
    const errors = [];
    context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
    await context.route(/^https?:/, (route) => route.abort());
    const page = await concurrentOpen(context);
    await switchBooks(page);
    await preserveText(page);
    await conflictingEdits(context, page);
    assert.deepEqual(errors, []);
    console.log(channel, browser.version(), 'PASS concurrent archive UI checks');
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
