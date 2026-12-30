const assert = require("node:assert/strict");
const run = require("./browser.cjs");

const exportedAt = "2026-02-01T00:00:00.000Z";
const archive = records => JSON.stringify({ format: "palimpsest-archive", schemaVersion: 1, exportedAt, records });
const row = id => ({ id, type: "note", title: id, body: "from file", tags: ["tag"], attachmentIds: ["asset"],
  createdAt: "2000-01-02T08:00:00+08:00", updatedAt: "2020-02-02T08:00:00+08:00", occurredAt: exportedAt });
const prepare = (page, text) => page.evaluate(async value => {
  const result = await service.preflightImport(new File([value], "archive.json"));
  window.preview = result.preview;
  return result;
}, text);
const replace = (page, confirmEmpty = false) => page.evaluate(empty =>
  service.replaceFromImport(window.preview, { confirm: true, confirmEmpty: empty }), confirmEmpty);
const snapshot = page => page.evaluate(() => service.snapshot());
const backup = page => page.evaluate(() => service.readImportBackup());
const seed = page => page.evaluate(() => service.create(row("original"), 0));

async function imports({ a, b, start }) {
  assert.ok((await seed(a)).ok);
  const original = await snapshot(b);
  assert.equal((await backup(a)).error.code, "NO_BACKUP");
  const file = archive([row("z"), row("a")]);
  assert.equal((await prepare(a, "{")).error.code, "INVALID_JSON");
  assert.equal((await prepare(a, archive([row("x"), row(" x ")]))).error.code, "DUPLICATE_ID");
  assert.deepEqual(await snapshot(b), original);
  assert.ok((await prepare(a, file)).ok);
  assert.equal(await a.evaluate(async () => (await service.replaceFromImport(preview)).error.code), "CONFIRMATION_REQUIRED");
  assert.deepEqual(await snapshot(b), original);
  console.log("PASS invalid files and unconfirmed plans do not write");

  assert.deepEqual(await replace(a), { ok: true, revision: 2 });
  const imported = await snapshot(b);
  assert.equal(imported.revision, 2);
  assert.deepEqual(imported.records, ["a", "z"].map(id => ({
    ...row(id), createdAt: "2000-01-02T00:00:00.000Z", updatedAt: "2020-02-02T00:00:00.000Z"
  })));
  const saved = await backup(b);
  assert.equal(saved.revision, 1);
  assert.deepEqual(JSON.parse(saved.text).records, original.records);
  await start(a);
  assert.deepEqual(await snapshot(a), imported);
  assert.deepEqual(await backup(a), saved);
  const exported = await a.evaluate(() => service.exportPortableArchive());
  const roundTrip = await prepare(b, exported.text);
  assert.equal(roundTrip.preview.unchanged, 2);
  assert.equal(roundTrip.preview.removed, 0);
  console.log("PASS one revision, UTC history, attachment IDs, reload and portable round trip");

  assert.equal(roundTrip.preview.replacesBackup, false);
  assert.equal((await replace(b)).error.code, "NO_CHANGES");
  assert.deepEqual(await snapshot(a), imported);
  assert.deepEqual(await backup(a), saved);
  console.log("PASS re-importing the same records does not erase the prior backup");

  assert.ok((await prepare(a, saved.text)).ok);
  assert.ok((await b.evaluate(() => service.revise("a", { title: "other tab" }, 2))).ok);
  const latest = await snapshot(b);
  assert.equal((await replace(a)).error.code, "STALE_STATE");
  assert.deepEqual(await snapshot(a), latest);
  assert.deepEqual(await backup(a), saved);
  console.log("PASS stale confirmation preserves the other tab and prior backup");

  const failureFile = archive([row("first"), row("second")]);
  assert.ok((await prepare(a, failureFile)).ok);
  assert.equal(await a.evaluate(async () => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      return put.call(this, key === "lastImportBackup" ? { ...value, text: "bad" } : value, key);
    };
    try {
      return (await service.replaceFromImport(preview, { confirm: true })).error.code;
    } finally { IDBObjectStore.prototype.put = put; }
  }), "BACKUP_FAILED");
  assert.deepEqual(await snapshot(b), latest);
  assert.deepEqual(await backup(b), saved);
  console.log("PASS backup verification failure aborts before clearing records");
  for (const mode of ["abort", "mismatch"]) {
    assert.ok((await prepare(a, failureFile)).ok);
    const [firstWrite, code] = await a.evaluate(async fault => {
      let firstWrite = false;
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (value) {
        const req = add.call(this, fault === "mismatch" ? { ...value, body: "wrong" } : value);
        req.addEventListener("success", () => {
          if (firstWrite) return;
          firstWrite = true;
          if (fault === "abort") this.transaction.abort();
        });
        return req;
      };
      try {
        const result = await service.replaceFromImport(preview, { confirm: true });
        return [firstWrite, result.error?.code];
      } finally { IDBObjectStore.prototype.add = add; }
    }, mode);
    assert.equal(firstWrite, true);
    assert.equal(code, mode === "abort" ? "TRANSACTION_FAILED" : "VERIFY_FAILED");
    assert.deepEqual(await snapshot(b), latest);
    assert.deepEqual(await backup(b), saved);
    console.log("PASS rollback after " + mode + " restores records, token and backup");
  }

  assert.deepEqual(await a.evaluate(async ({ incoming, wrong }) => {
    const data = JSON.parse(incoming);
    const args = { confirm: true, backupText: wrong };
    return [
      (await db.replaceArchive(data, 3)).error.code,
      (await db.replaceArchive(data, 3, args)).error.code,
      (await db.replaceArchive({ ...data, records: [data.records[0], data.records[0]] }, 3, args)).error.code,
      (await db.replaceArchive({ ...data, records: [] }, 3, args)).error.code
    ];
  }, { incoming: file, wrong: saved.text }), ["CONFIRMATION_REQUIRED", "BACKUP_MISMATCH", "DUPLICATE_ID", "EMPTY_CONFIRMATION_REQUIRED"]);
  assert.deepEqual(await snapshot(b), latest);
  assert.deepEqual(await backup(b), saved);
  console.log("PASS adapter rejects invalid commands and unrelated backups");

  assert.ok((await prepare(a, saved.text)).ok);
  assert.equal((await replace(a)).revision, 4);
  assert.deepEqual((await snapshot(b)).records, original.records);
  assert.deepEqual(JSON.parse((await backup(b)).text).records, latest.records);
  console.log("PASS restoring a backup uses ordinary preflight and rotates the backup");

  assert.ok((await prepare(a, archive([]))).preview.clearsArchive);
  assert.equal((await replace(a)).error.code, "EMPTY_CONFIRMATION_REQUIRED");
  assert.deepEqual((await snapshot(b)).records, original.records);
  assert.equal((await replace(a, true)).revision, 5);
  assert.deepEqual(await snapshot(b), { records: [], revision: 5 });
  const beforeEmpty = await backup(b);
  assert.deepEqual(JSON.parse(beforeEmpty.text).records, original.records);
  assert.ok((await prepare(a, file)).ok);
  assert.equal((await replace(a)).revision, 6);
  assert.deepEqual(await backup(b), beforeEmpty);
  console.log("PASS explicit clear and import into an empty archive retain recovery data");

  await Promise.all([prepare(a, archive([row("L")])), prepare(b, archive([row("R")]))]);
  const results = await Promise.all([replace(a), replace(b)]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.find(result => !result.ok).error.code, "STALE_STATE");
  const state = await snapshot(b);
  assert.equal(state.revision, 7);
  assert.deepEqual(state.records.map(record => record.id), [results[0].ok ? "L" : "R"]);
  assert.deepEqual(JSON.parse((await backup(a)).text).records, imported.records);
  console.log("PASS racing replacements produce one complete winner and one stale result");

  const boundary = await a.evaluate(async () => {
    const data = { format: "palimpsest-archive", schemaVersion: 1, exportedAt: "2026-01-01T00:00:00.000Z",
      records: Array.from({ length: 10000 }, (_, i) => row(String(i))) };
    const plan = await service.preflightImport(JSON.stringify(data));
    return service.replaceFromImport(plan.preview, { confirm: true });
  });
  assert.deepEqual(boundary, { ok: true, revision: 8 });
  assert.equal(await b.evaluate(async () => (await service.snapshot()).records.length), 10000);
  console.log("PASS 10,000 records commit at the inclusive count limit");
}

async function quota({ a, b }) {
  assert.ok((await seed(a)).ok);
  const original = await snapshot(b);
  assert.ok((await prepare(a, archive([{ ...row("large"), body: "字".repeat(190000) }]))).ok);
  assert.equal((await replace(a)).error.code, "QUOTA_EXCEEDED");
  assert.deepEqual(await snapshot(b), original);
  assert.equal((await backup(b)).error.code, "NO_BACKUP");
  console.log("PASS quota abort rolls back replacement including the new backup");
}

run(imports).then(() => run(quota, { quotaSize: 200000 })).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
