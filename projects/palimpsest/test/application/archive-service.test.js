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

test("service validates before asking storage to write", async () => {
  const storage = memoryAdapter();
  const service = createArchiveService(storage);
  const result = await service.create({ id: "bad" }, 0);

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "VALIDATION_FAILED");
  assert.equal((await service.snapshot()).records.length, 0);
});

test("service creates a validated record", async () => {
  const service = createArchiveService(memoryAdapter());
  const result = await service.create(record(), 0);

  assert.equal(result.ok, true);
  assert.equal((await service.snapshot()).records[0].id, "record-1");
});

test("service revises a record without allowing ID changes", async () => {
  const service = createArchiveService(memoryAdapter([record()]));
  const rejected = await service.revise("record-1", { id: "other" }, 0);
  assert.equal(rejected.error.code, "IMMUTABLE_ID");

  const updated = await service.revise("record-1", { title: "Changed" }, 0);
  assert.equal(updated.ok, true);
  assert.equal((await service.snapshot()).records[0].title, "Changed");
});

test("service removes a record through the adapter", async () => {
  const service = createArchiveService(memoryAdapter([record()]));
  const result = await service.remove("record-1", 0);

  assert.equal(result.ok, true);
  assert.equal((await service.snapshot()).records.length, 0);
});
