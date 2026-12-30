import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_FORMAT, ARCHIVE_SCHEMA_VERSION, MAX_ARCHIVE_BYTES,
  parseArchive, serializeArchive, validateArchive
} from "../../src/archive/portable-archive.js";

const at = "2026-12-30T04:18:00.000Z";
const row = (id = "r") => ({
  id, type: "note", title: "Example", body: "A small entry.",
  occurredAt: at, createdAt: at, updatedAt: at, tags: ["sample"], attachmentIds: []
});
const archive = (records = [row()]) => ({
  format: ARCHIVE_FORMAT, schemaVersion: ARCHIVE_SCHEMA_VERSION,
  exportedAt: at, records
});

test("validates and normalizes a portable archive without mutating its input", () => {
  const input = archive([{ ...row(), occurredAt: "2026-12-30T12:18:00.000+08:00" }]);
  const before = structuredClone(input);
  const result = validateArchive(input);
  assert.equal(result.ok, true);
  assert.equal(result.value.records[0].occurredAt, at);
  assert.deepEqual(input, before);
});

test("rejects unknown envelope and record fields", () => {
  assert.equal(validateArchive({ ...archive(), privateExtra: true }).ok, false);
  assert.equal(validateArchive(archive([{ ...row(), extra: true }])).ok, false);
});

test("rejects unsupported formats and future schema versions", () => {
  assert.equal(validateArchive({ ...archive(), format: "other" }).ok, false);
  assert.equal(validateArchive({ ...archive(), schemaVersion: 2 }).ok, false);
});

test("rejects invalid export timestamps and malformed records", () => {
  assert.equal(validateArchive({ ...archive(), exportedAt: "2026-12-30T04:18:00Z" }).ok, false);
  assert.equal(validateArchive(archive([{ ...row(), title: "" }])).ok, false);
});

test("rejects duplicate record IDs", () => {
  const result = validateArchive(archive([row("same"), row("same")]));
  assert.equal(result.ok, false);
  assert.match(result.issues[0].message, /unique/);
});

test("parses valid JSON and rejects malformed, oversized and non-text input", () => {
  const text = JSON.stringify(archive());
  assert.equal(parseArchive(text).ok, true);
  assert.equal(parseArchive("{").ok, false);
  assert.equal(parseArchive(123).ok, false);
  assert.equal(parseArchive(text, { maxBytes: 8 }).ok, false);
});

test("serializes one snapshot with deterministic injected export time", () => {
  const result = serializeArchive({ revision: 9, records: [row()] }, {
    clock: () => new Date(at)
  });
  assert.equal(result.ok, true);
  assert.equal(result.text.endsWith("\n"), true);
  assert.deepEqual(JSON.parse(result.text), archive());
});

test("serialization rejects invalid snapshots and clocks", () => {
  assert.equal(serializeArchive({ records: [{ ...row(), id: "" }] }).error.code, "INVALID_SNAPSHOT");
  assert.equal(serializeArchive({ records: [row()] }, { clock: () => "not a date" }).error.code, "INVALID_CLOCK");
});

test("enforces the archive byte limit after normalization", () => {
  const result = serializeArchive({ records: [row()] }, {
    clock: () => new Date(at), maxBytes: 10
  });
  assert.equal(result.ok, false);
});
