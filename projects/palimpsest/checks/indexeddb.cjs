const assert = require("node:assert/strict");
const run = require("./browser.cjs");

run(async ({ a, b, start }) => {
  await Promise.all([a,b].map(async page => {
    assert.deepEqual(await page.evaluate(() => service.snapshot()), { revision: 0, records: [] });
  }));
  console.log("PASS two tabs share revision zero");

  assert.deepEqual(await a.evaluate(async () => {
    const original = IDBDatabase.prototype.transaction;
    let completed = false;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = original.apply(this, args);
      tx.addEventListener("complete", () => { completed = true; });
      return tx;
    };
    try {
      const result = await service.create(row("a"), 0);
      return [result, completed];
    } finally { IDBDatabase.prototype.transaction = original; }
  }), [{ ok: true, revision: 1 }, true]);
  await start(a); // Navigate again, discarding all JS state.
  const first = await a.evaluate(() => service.snapshot());
  assert.equal(first.revision, 1);
  assert.deepEqual(first.records.map(r => r.id), ["a"]);
  console.log("PASS transaction completes before success and data survives navigation");

  assert.equal(await b.evaluate(async () => (await service.create(row("b"), 0)).error.code), "STALE_STATE");
  assert.deepEqual(await b.evaluate(() => service.snapshot()), first);
  assert.equal(await b.evaluate(async () => (await service.create(row("b"), (await service.snapshot()).revision)).revision), 2);
  const both = await a.evaluate(() => service.snapshot());
  assert.deepEqual(both.records.map(r => r.id), ["a","b"]);
  console.log("PASS stale write rejected and explicit retry succeeds");

  assert.deepEqual(await a.evaluate(async () => {
    const range = IDBKeyRange.bound("a","b");
    return [
      (await service.remove(range, 2)).error.code,
      (await db.commit({ type: "remove", id: range }, 2)).error.code,
      (await service.create({ ...row("c"), title: "" }, 2)).error.code,
      (await db.commit({ type: "create", record: { id: "c" } }, 2)).error.code,
      (await service.create(row("a"), 2)).error.code,
      (await service.remove("missing", 2)).error.code
    ];
  }), ["INVALID_ID", "INVALID_ID", "VALIDATION_FAILED", "VALIDATION_FAILED", "DUPLICATE_ID", "NOT_FOUND"]);
  assert.deepEqual(await b.evaluate(() => service.snapshot()), both);
  console.log("PASS single-ID guard and rejected writes preserve both rows and revision");

  const exported = await a.evaluate(async () => {
    const data = await service.exportSnapshot();
    const saved = structuredClone(data);
    data.records[0].title = "external edit";
    data.records[0].tags.push("external tag");
    data.records.pop();
    return saved;
  });
  assert.deepEqual(exported, both);
  assert.deepEqual(await b.evaluate(() => service.snapshot()), both);
  console.log("PASS S-08 detached export preserves records and revision");

  assert.deepEqual(await a.evaluate(async () => {
    const original = IDBObjectStore.prototype.getAll;
    let scans = 0;
    IDBObjectStore.prototype.getAll = function (...args) {
      if (this.name === "records") scans++;
      return original.apply(this, args);
    };
    try {
      const target = await openStore("point-read");
      const s = serviceFor(target);
      await s.create(row("first"), 0);
      await s.create(row("second"), 1);
      const edited = await s.revise("second", { title: "saved" }, 2);
      const selected = await target.readRecord("second");
      const missing = await s.revise("absent", { title: "edit" }, 3);
      const stale = await s.revise("first", { title: "edit" }, 2);
      target.close();
      return [scans, edited.revision, selected.record.title, selected.revision, missing.error.code, stale.error.code];
    } finally { IDBObjectStore.prototype.getAll = original; }
  }), [0, 3, "saved", 3, "NOT_FOUND", "STALE_STATE"]);
  console.log("PASS edit reads one record without scanning all record bodies");

  assert.deepEqual(await a.evaluate(async () => {
    const original = IDBObjectStore.prototype.add;
    let added = false;
    IDBObjectStore.prototype.add = function (...args) {
      const request = original.apply(this, args);
      request.addEventListener("success", () => {
        added = true;
        this.transaction.abort();
      });
      return request;
    };
    try {
      const result = await service.create(row("aborted"), 2);
      return [added, result.error.code];
    } finally { IDBObjectStore.prototype.add = original; }
  }), [true, "TRANSACTION_FAILED"]);
  assert.deepEqual(await b.evaluate(() => service.snapshot()), both);
  console.log("PASS abort after add success rolls back row and revision");

  assert.deepEqual(await a.evaluate(async () => {
    const original = IDBObjectStore.prototype.getAll;
    const errors = [];
    const capture = e => errors.push(String(e.reason));
    window.addEventListener("unhandledrejection", capture);
    IDBObjectStore.prototype.getAll = function (...args) {
      const req = original.apply(this, args);
      if (this.name === "meta") this.transaction.abort();
      return req;
    };
    let caught = false;
    try { await service.snapshot(); } catch { caught = true; }
    finally { IDBObjectStore.prototype.getAll = original; }
    await new Promise(resolve => setTimeout(resolve, 100));
    window.removeEventListener("unhandledrejection", capture);
    return [caught, errors];
  }), [true, []]);
  console.log("PASS aborted read rejects without a second unhandled rejection");

  const [during, ...race] = await Promise.all([
    a.evaluate(() => service.exportSnapshot()),
    ...[a,b].map((page,index) => page.evaluate(i => service.revise("a", { title: "edit" + i }, 2), index))
  ]);
  assert.equal(race.filter(r => r.ok).length, 1);
  assert.equal(race.find(r => !r.ok).error.code, "STALE_STATE");
  const edited = await b.evaluate(() => service.snapshot());
  assert.equal(edited.revision, 3);
  assert.equal(edited.records.find(r => r.id === "a").title, "edit" + race.findIndex(r => r.ok));
  assert.deepEqual(during, during.revision === 2 ? both : edited);
  console.log("PASS competing edits have exactly one winner");

  assert.deepEqual(await a.evaluate(async () => {
    const command = { type: "remove", id: "a" };
    const result = db.commit(command, 3);
    command.id = "b";
    const saved = await result;
    db.close();
    const closed = await service.remove("b", 4);
    const reopened = await openStore("synthetic");
    const snapshot = await reopened.readSnapshot();
    reopened.close();
    return [saved.revision, closed.error.code, snapshot.revision, snapshot.records.map(r => r.id)];
  }), [4, "CLOSED", 4, ["b"]]);
  console.log("PASS captured delete target, closed connection and reopen");

  assert.deepEqual(await a.evaluate(async () => {
    const adapter = await openStore("metadata");
    const s = serviceFor(adapter);
    await s.create(row("a"), 0);
    const raw = await new Promise(resolve => {
      const req = indexedDB.open("metadata");
      req.onsuccess = () => resolve(req.result);
    });
    const codes = [];
    for (const value of [null, "bad", undefined, -1, Number.MAX_SAFE_INTEGER]) {
      const tx = raw.transaction("meta", "readwrite");
      const meta = tx.objectStore("meta");
      if (value === null) meta.delete("revision");
      else meta.put(value, "revision");
      await new Promise(resolve => { tx.oncomplete = resolve; });
      const token = value === Number.MAX_SAFE_INTEGER ? value : 0;
      let rejected = false;
      try { await s.snapshot(); } catch { rejected = true; }
      if (rejected !== (token === 0)) throw Error("unexpected metadata read");
      codes.push((await s.remove("a", token)).error.code);
    }
    const after = await s.snapshot();
    raw.close();
    adapter.close();
    return [codes, after.records.length, after.revision];
  }), [["INVALID_REVISION", "INVALID_REVISION", "INVALID_REVISION", "INVALID_REVISION", "REVISION_EXHAUSTED"], 1, Number.MAX_SAFE_INTEGER]);
  console.log("PASS invalid, missing and exhausted revisions cannot reset or advance");

  assert.deepEqual(await a.evaluate(async () => {
    const upgraded = await openStore("synthetic", 2);
    const result = await upgraded.readSnapshot();
    upgraded.close();
    const raw = await new Promise(resolve => {
      const request = indexedDB.open("blocked", 1);
      request.onsuccess = () => resolve(request.result);
    });
    let blocked = false;
    try { await openStore("blocked", 2); } catch (error) { blocked = /blocked/.test(error.message); }
    raw.close();
    const version = await new Promise((resolve,reject) => {
      const request = indexedDB.open("blocked");
      request.onsuccess = () => { resolve(request.result.version); request.result.close(); };
      request.onerror = () => reject(request.error);
    });
    return [result.revision, blocked, version];
  }), [4, true, 1]);
  assert.equal(await b.evaluate(async () => (await service.remove("b", 4)).error.code), "CLOSED");
  console.log("PASS version changes release other tabs and abandoned upgrades do not run");

  assert.equal(await a.evaluate(async () => {
    const { createIndexedDbAdapter } = await import("/src/storage/indexeddb-adapter.js");
    try { await createIndexedDbAdapter({ indexedDB: null }); }
    catch (error) { return /unavailable/.test(error.message); }
    return false;
  }), true);
  console.log("PASS unavailable storage fails explicitly");
}).then(() => run(async ({ a, b }) => {
  assert.deepEqual(await a.evaluate(() => service.create(row("seed"), 0)), { ok: true, revision: 1 });
  const before = await b.evaluate(() => service.snapshot());
  const failed = await a.evaluate(() => service.create({ ...row("large"), body: "字".repeat(190000) }, 1));
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, "QUOTA_EXCEEDED");
  assert.deepEqual(await b.evaluate(() => service.snapshot()), before);
  console.log("PASS S-10 Chromium quota refusal preserves the previous snapshot");
}, { quotaSize: 200000 })).catch(error => { console.error(error); process.exitCode = 1; });
