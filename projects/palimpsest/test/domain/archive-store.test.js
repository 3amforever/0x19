import test from "node:test";
import assert from "node:assert/strict";
import { createArchiveStore } from "../../src/domain/archive-store.js";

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

test("creates a record and advances the archive revision", () => {
  const store = createArchiveStore();
  const result = store.create(record());

  assert.equal(result.ok, true);
  assert.equal(result.revision, 1);
  assert.equal(store.snapshot().records.length, 1);
});

test("rejects duplicate record IDs without changing state", () => {
  const store = createArchiveStore([record()]);
  const before = store.snapshot();
  const result = store.create(record());

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "DUPLICATE_ID");
  assert.deepEqual(store.snapshot(), before);
});

test("rejects stale writes without overwriting newer state", () => {
  const store = createArchiveStore();
  const firstSnapshot = store.snapshot();
  store.create(record("first"), firstSnapshot.revision);

  const stale = store.create(record("second"), firstSnapshot.revision);

  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, "STALE_STATE");
  assert.deepEqual(store.snapshot().records.map((item) => item.id), ["first"]);
});

test("revises a record while keeping its ID immutable", () => {
  const store = createArchiveStore([record()]);
  const result = store.revise("record-1", { title: "Updated title" });

  assert.equal(result.ok, true);
  assert.equal(result.record.title, "Updated title");
  assert.equal(result.record.id, "record-1");
});

test("rejects attempts to change a record ID", () => {
  const store = createArchiveStore([record()]);
  const before = store.snapshot();
  const result = store.revise("record-1", { id: "record-2" });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, "IMMUTABLE_FIELD");
  assert.deepEqual(store.snapshot(), before);
});

test("returns defensive snapshots that cannot mutate internal state", () => {
  const store = createArchiveStore([record()]);
  const copy = store.snapshot();
  copy.records[0].title = "Tampered outside";

  assert.equal(store.snapshot().records[0].title, "A note");
});

test("removes an existing record and advances revision", () => {
  const store = createArchiveStore([record()]);
  const result = store.remove("record-1");

  assert.equal(result.ok, true);
  assert.equal(store.snapshot().revision, 1);
  assert.equal(store.snapshot().records.length, 0);
});

test("rejects invalid initial archives", () => {
  assert.throws(() => createArchiveStore([record(), record()]), /duplicate record IDs/);
});
