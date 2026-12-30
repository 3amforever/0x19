import test from "node:test";
import assert from "node:assert/strict";
import { createArchiveService } from "../../src/application/archive-service.js";

const record = (id = "record-1") => ({
  id,
  type: "note",
  title: "A note",
  body: "Text",
  occurredAt: "2026-12-30T09:00:00.000Z",
  createdAt: "2026-12-30T09:00:00.000Z",
  updatedAt: "2026-12-30T09:00:00.000Z",
  tags: [],
  attachmentIds: []
});

function memoryAdapter(initial = []) {
  let revision = 0;
  let records = structuredClone(initial);
  return {
    async readSnapshot() {
      return { revision, records: structuredClone(records) };
    },
    async commit(command, expectedRevision) {
      if (expectedRevision !== revision) return { ok: false, error: { code: "STALE_STATE" } };
      if (command.type === "create") {
        if (records.some((item) => item.id === command.record.id)) return { ok: false, error: { code: "DUPLICATE_ID" } };
        records.push(structuredClone(command.record));
      } else if (command.type === "put") {
        const index = records.findIndex((item) => item.id === command.record.id);
        if (index < 0) return { ok: false, error: { code: "NOT_FOUND" } };
        records[index] = structuredClone(command.record);
      } else if (command.type === "remove") {
        const index = records.findIndex((item) => item.id === command.id);
        if (index < 0) return { ok: false, error: { code: "NOT_FOUND" } };
        records.splice(index, 1);
      }
      revision += 1;
      return { ok: true, revision };
    }
  };
}

const fixedClock = () => new Date("2026-12-30T04:18:00.000Z");

test("service validates before asking storage to write", async () => {
  const storage = memoryAdapter();
  const service = createArchiveService(storage, { clock: fixedClock });
  const result = await service.create({ id: "bad" }, 0);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "VALIDATION_FAILED");
  assert.equal((await service.snapshot()).records.length, 0);
});

test("service assigns creation timestamps and normalizes event time", async () => {
  const service = createArchiveService(memoryAdapter(), { clock: fixedClock });
  const input = { ...record(), occurredAt: "2026-12-30T12:00:00+08:00" };
  delete input.createdAt;
  delete input.updatedAt;
  const result = await service.create(input, 0);
  assert.equal(result.ok, true);
  const saved = (await service.snapshot()).records[0];
  assert.equal(saved.occurredAt, "2026-12-30T04:00:00.000Z");
  assert.equal(saved.createdAt, "2026-12-30T04:18:00.000Z");
  assert.equal(saved.updatedAt, "2026-12-30T04:18:00.000Z");
});

test("service revises a record without allowing ID or managed timestamp changes", async () => {
  const service = createArchiveService(memoryAdapter([record()]), { clock: fixedClock });
  const rejected = await service.revise("record-1", { id: "other" }, 0);
  assert.equal(rejected.error.code, "IMMUTABLE_FIELD");
  const timestampRejected = await service.revise("record-1", { createdAt: "2020-01-01T00:00:00Z" }, 0);
  assert.equal(timestampRejected.error.code, "IMMUTABLE_FIELD");

  const updated = await service.revise("record-1", { title: "Changed" }, 0);
  assert.equal(updated.ok, true);
  const saved = (await service.snapshot()).records[0];
  assert.equal(saved.title, "Changed");
  assert.equal(saved.createdAt, "2026-12-30T09:00:00.000Z");
  assert.equal(saved.updatedAt, "2026-12-30T04:18:00.000Z");
});

test("service removes a record through the adapter", async () => {
  const service = createArchiveService(memoryAdapter([record()]), { clock: fixedClock });
  const result = await service.remove("record-1", 0);
  assert.equal(result.ok, true);
  assert.equal((await service.snapshot()).records.length, 0);
});

test("service exports a portable archive from one detached snapshot", async () => {
  const service = createArchiveService(memoryAdapter([record()]), { clock: fixedClock });
  const result = await service.exportPortableArchive();
  assert.equal(result.ok, true);
  const archive = JSON.parse(result.text);
  assert.equal(archive.format, "palimpsest-archive");
  assert.equal(archive.schemaVersion, 1);
  assert.equal(archive.exportedAt, "2026-12-30T04:18:00.000Z");
  assert.equal(archive.records[0].id, "record-1");
});

test("service reports portable export read failures without producing a file", async () => {
  const service = createArchiveService({
    readSnapshot: async () => { throw new Error("unavailable"); },
    commit: async () => assert.fail("unexpected write")
  }, { clock: fixedClock });
  const result = await service.exportPortableArchive();
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "EXPORT_READ_FAILED");
});
