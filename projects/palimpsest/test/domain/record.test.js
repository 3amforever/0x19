import test from "node:test";
import assert from "node:assert/strict";
import { validateRecord } from "../../src/domain/record.js";

const validRecord = () => ({
  id: "record-1",
  type: "note",
  title: "A first note",
  body: "Hello, archive.",
  occurredAt: "2026-12-30T09:00:00.000Z",
  createdAt: "2026-12-30T09:00:00.000Z",
  updatedAt: "2026-12-30T09:00:00.000Z",
  tags: ["personal", "draft"],
  attachmentIds: []
});

test("accepts a valid record and returns a normalized copy", () => {
  const input = validRecord();
  const result = validateRecord(input);

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, input);
  assert.notEqual(result.value, input);
});

test("rejects non-object input", () => {
  const result = validateRecord(null);

  assert.equal(result.ok, false);
  assert.equal(result.issues[0].path, "$");
});

test("rejects invalid timestamps without a timezone", () => {
  const input = validRecord();
  input.occurredAt = "2026-12-30T09:00:00";

  const result = validateRecord(input);

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.path === "occurredAt"));
});

test("rejects an overlong title", () => {
  const input = validRecord();
  input.title = "x".repeat(201);

  const result = validateRecord(input);

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.path === "title"));
});

test("deduplicates tags and attachment IDs in the returned copy", () => {
  const input = validRecord();
  input.tags = ["art", "art", " diary "];
  input.attachmentIds = ["asset-1", "asset-1"];

  const result = validateRecord(input);

  assert.equal(result.ok, true);
  assert.deepEqual(result.value.tags, ["art", "diary"]);
  assert.deepEqual(result.value.attachmentIds, ["asset-1"]);
});

test("does not mutate invalid input", () => {
  const input = validRecord();
  input.tags = ["", "valid"];
  const before = structuredClone(input);

  validateRecord(input);

  assert.deepEqual(input, before);
});
