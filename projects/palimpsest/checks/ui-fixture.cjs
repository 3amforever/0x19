const assert = require('node:assert/strict');

function archive(count = 24) {
  const exportedAt = '2026-03-01T00:00:00.000Z';
  const records = Array.from({ length: count }, (_, i) => {
    const id = 'R-' + String(i + 1).padStart(2, '0');
    const occurredAt = new Date(Date.parse(exportedAt) - (i + 1) * 86400000).toISOString();
    return {
      id, title: id, body: '', occurredAt, createdAt: occurredAt, updatedAt: occurredAt,
      type: i === 32 ? 'event' : 'note', tags: [i % 2 ? 'T-1' : 'T-0'], attachmentIds: [],
    };
  });
  return { format: 'palimpsest-archive', schemaVersion: 1, exportedAt, records };
}

async function upload(page, data) {
  await page.setInputFiles('#file', {
    name: 'records.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
}

async function blankBook(page, label = '我的手记') {
  await page.waitForSelector('#empty');
  assert.equal(await page.textContent('#book span'), label);
  assert.equal(await page.locator('.front').count(), 0);
}

async function importRows(page, data = archive()) {
  await page.click('#archive');
  await upload(page, data);
  await page.click('#confirmPlan');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  await page.waitForSelector('.front');
  assert.equal(Number(await page.textContent('#total')), data.records.length);
}

module.exports = { archive, blankBook, importRows, upload };
