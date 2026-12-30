import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createArchiveService } from "../../src/application/archive-service.js";
import { MAX_ARCHIVE_BYTES, MAX_ARCHIVE_RECORDS, parseArchive, serializeArchive } from "../../src/archive/portable-archive.js";

const at = "2026-01-02T03:04:05.000Z";
const row = id => ({ id, type: "note", title: "Example", body: "Text", occurredAt: at,
  createdAt: at, updatedAt: at, tags: [], attachmentIds: [] });
const file = (records, changes = {}) => JSON.stringify({
  format: "palimpsest-archive", schemaVersion: 1, exportedAt: at, records, ...changes
});

function fixture(records = [row("old")], overrides = {}) {
  const calls = [];
  const storage = {
    async readSnapshot() { calls.push("read"); return { revision: 7, records }; },
    async commit() { calls.push("unexpected commit"); },
    async readImportBackup() { return undefined; },
    async replaceArchive(...args) { calls.push(args); return { ok: true, revision: 8 }; },
    ...overrides
  };
  return { service: createArchiveService(storage, { clock: () => new Date(at) }), calls };
}

test("classifies invalid inputs before accessing the database", async () => {
  const { service, calls } = fixture();
  for (const [source, code] of [
    [null, "INVALID_INPUT"], ["{", "INVALID_JSON"], ["[]", "INVALID_ENVELOPE"],
    [file([], { format: "other" }), "UNSUPPORTED_FORMAT"],
    [file([], { schemaVersion: 2, future: true }), "UNSUPPORTED_VERSION"],
    [file([], { exportedAt: "bad" }), "INVALID_EXPORTED_AT"],
    [file([], { revisions: [] }), "UNKNOWN_FIELD"], [file([{ ...row("x"), extra: 1 }]), "UNKNOWN_FIELD"],
    [file([row("x"), row(" x ")]), "DUPLICATE_ID"],
    [file([{ ...row("x"), occurredAt: "2026-02-29T12:00:00Z" }]), "INVALID_RECORD"],
    [file(Array(MAX_ARCHIVE_RECORDS + 1).fill(null)), "TOO_MANY_RECORDS"],
    [new Blob([new Uint8Array([0xff, 0xfe])]), "INVALID_ENCODING"]
  ]) {
    const result = await service.preflightImport(source);
    assert.equal(result.error.code, code);
    assert.equal(result.preview, undefined);
  }
  assert.deepEqual(calls, []);
});

test("file size is checked before reading and decoding errors are separate", async () => {
  const { service, calls } = fixture();
  let reads = 0;
  class Broken extends Blob {
    async arrayBuffer() { reads++; throw new Error("read interrupted"); }
  }
  class Huge extends Broken { get size() { return MAX_ARCHIVE_BYTES + 1; } }
  assert.equal((await service.preflightImport(new Huge())).error.code, "ARCHIVE_TOO_LARGE");
  assert.equal(reads, 0);
  assert.equal((await service.preflightImport(new Broken())).error.code, "FILE_READ_FAILED");
  assert.equal(reads, 1);
  assert.deepEqual(calls, []);
});

test("v1 accepts exactly 10,000 rows and refuses the next", () => {
  const records = Array.from({ length: MAX_ARCHIVE_RECORDS }, (_, i) => row(String(i)));
  assert.equal(parseArchive(file(records)).value.records.length, MAX_ARCHIVE_RECORDS);
  records.push(row("next"));
  assert.equal(serializeArchive({ records }).error.code, "TOO_MANY_RECORDS");
});

test("UTF-8 source and normalized export respect inclusive byte limits", () => {
  const records = [{ ...row("字"), title: "档案" }];
  const options = { clock: () => at };
  const { text } = serializeArchive({ records }, options);
  const maxBytes = Buffer.byteLength(text);
  assert.ok(maxBytes > text.length);
  assert.ok(parseArchive(text, { maxBytes }).ok);
  assert.equal(parseArchive(text + " ", { maxBytes }).code, "ARCHIVE_TOO_LARGE");
  assert.equal(parseArchive(file(records), { maxBytes: maxBytes - 1 }).code, "ARCHIVE_TOO_LARGE");
  assert.equal(serializeArchive({ records }, { ...options, maxBytes: maxBytes - 1 }).error.code, "ARCHIVE_TOO_LARGE");
});

test("an offset must not expand the UTC year beyond v1's four digits", () => {
  for (const occurredAt of ["0000-01-01T00:00:00+01:00", "9999-12-31T23:59:59-01:00"]) {
    const parsed = parseArchive(file([{ ...row("x"), occurredAt }]));
    assert.equal(parsed.code, "INVALID_RECORD");
    assert.equal(parsed.issues[0].path, "records[0].occurredAt");
  }
});

test("preview is read-only, counts all changes and hides the submitted records", async () => {
  const { service, calls } = fixture([row("a"), row("b"), row("c")]);
  const source = file([row("a"), { ...row("b"), title: "revised" }, { ...row("d"), attachmentIds: ["ref", "ref"] }]);
  const { preview } = await service.preflightImport(new Blob([source]));
  assert.deepEqual(calls, ["read"]);
  assert.ok(Object.isFrozen(preview));
  assert.deepEqual(preview, { schemaVersion: 1, exportedAt: at, expectedRevision: 7, currentCount: 3,
    incomingCount: 3, added: 1, updated: 1, unchanged: 1, removed: 1, attachmentReferences: 1,
    clearsArchive: false, replacesBackup: true });
});

test("explicit confirmation binds one private plan to one service and one attempt", async () => {
  const { service, calls } = fixture();
  const { preview } = await service.preflightImport(file([row("new")]));
  const options = { confirm: true };
  assert.equal((await service.replaceFromImport(preview, { confirm: "yes" })).error.code, "CONFIRMATION_REQUIRED");
  assert.equal((await fixture().service.replaceFromImport(preview, options)).error.code, "INVALID_PREVIEW");
  assert.equal((await service.replaceFromImport({ ...preview }, options)).error.code, "INVALID_PREVIEW");
  assert.deepEqual(calls, ["read"]);
  const first = service.replaceFromImport(preview, options);
  assert.equal((await service.replaceFromImport(preview, options)).error.code, "INVALID_PREVIEW");
  assert.equal((await first).revision, 8);
  assert.equal(calls[1][1], 7);
  assert.deepEqual(parseArchive(calls[1][2].backupText).value.records, [row("old")]);
});

test("empty replacement requires a distinct confirmation", async () => {
  const { service, calls } = fixture();
  const { preview } = await service.preflightImport(file([]));
  assert.equal(preview.clearsArchive, true);
  assert.equal((await service.replaceFromImport(preview, { confirm: true })).error.code, "EMPTY_CONFIRMATION_REQUIRED");
  assert.deepEqual(calls, ["read"]);
  assert.ok((await service.replaceFromImport(preview, { confirm: true, confirmEmpty: true })).ok);
});

test("cancelling a preview releases its plan without touching the active archive", async () => {
  const { service, calls } = fixture();
  const { preview } = await service.preflightImport(file([row("new")]));
  assert.equal(service.cancelImport(preview), true);
  assert.equal(service.cancelImport(preview), false);
  assert.equal((await service.replaceFromImport(preview, { confirm: true })).error.code, "INVALID_PREVIEW");
  assert.deepEqual(calls, ["read"]);
});

test("the actual 25 MiB boundary includes trailing whitespace", () => {
  const text = file([]).padEnd(MAX_ARCHIVE_BYTES, " ");
  assert.ok(parseArchive(text).ok);
  assert.equal(parseArchive(text + " ").code, "ARCHIVE_TOO_LARGE");
});

test("invalid existing data, read failures and unsupported adapters cannot reach replacement", async () => {
  for (const [scope, code] of [
    [fixture([{ ...row("bad"), unknown: "field" }]), "BACKUP_FAILED"],
    [fixture([], { readSnapshot: async () => { throw Error(); } }), "IMPORT_READ_FAILED"],
    [fixture([], { readSnapshot: async () => ({ revision: -1, records: [] }) }), "INVALID_REVISION"],
    [fixture([], { replaceArchive: undefined }), "IMPORT_UNSUPPORTED"]
  ]) {
    assert.equal((await scope.service.preflightImport(file([]))).error.code, code);
    assert.ok(scope.calls.every(call => call === "read"));
  }
});

test("replacement failure consumes the plan and never retries individual writes", async () => {
  const { service, calls } = fixture([], { async replaceArchive() { throw Error("interrupted"); } });
  const { preview } = await service.preflightImport(file([row("a")]));
  const confirm = () => service.replaceFromImport(preview, { confirm: true });
  assert.equal((await confirm()).error.code, "IMPORT_FAILED");
  assert.equal((await confirm()).error.code, "INVALID_PREVIEW");
  assert.deepEqual(calls, ["read"]);
});

test("the checked-in example imports and preserves all historical instants", async () => {
  const example = readFileSync(new URL("../../examples/archive.example.json", import.meta.url), "utf8");
  const { service, calls } = fixture([]);
  const { preview } = await service.preflightImport(example);
  assert.ok((await service.replaceFromImport(preview, { confirm: true })).ok);
  assert.deepEqual(calls[1][0], JSON.parse(example));
});

test("missing, corrupt and unreadable backups are distinct failures", async () => {
  const bad = fixture([], { readImportBackup: async () => ({ revision: 1, text: "{" }) });
  const unreadable = fixture([], { readImportBackup: async () => { throw Error(); } });
  assert.equal((await fixture().service.readImportBackup()).error.code, "NO_BACKUP");
  assert.equal((await bad.service.readImportBackup()).error.code, "INVALID_BACKUP");
  assert.equal((await unreadable.service.readImportBackup()).error.code, "BACKUP_READ_FAILED");
});
