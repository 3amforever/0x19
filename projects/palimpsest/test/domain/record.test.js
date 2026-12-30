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

test("normalizes explicit offsets to the same UTC instant", () => {
  const input = validRecord();
  input.occurredAt = "2026-12-30T12:00:00+08:00";
  const result = validateRecord(input);
  assert.equal(result.ok, true);
  assert.equal(result.value.occurredAt, "2026-12-30T04:00:00.000Z");
});

test("normalizes timestamps to millisecond precision", () => {
  const input = validRecord();
  input.createdAt = "2026-12-30T09:00:00Z";
  const result = validateRecord(input);
  assert.equal(result.ok, true);
  assert.equal(result.value.createdAt, "2026-12-30T09:00:00.000Z");
});

test("rejects invalid timestamps without a timezone", () => {
  const input = validRecord();
  input.occurredAt = "2026-12-30T09:00:00";
  const result = validateRecord(input);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.path === "occurredAt"));
});

test("rejects impossible calendar dates", () => {
  const input = validRecord();
  input.occurredAt = "2026-02-30T09:00:00Z";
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
