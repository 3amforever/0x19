import { validateRecord } from "../domain/record.js";

export const ARCHIVE_FORMAT = "palimpsest-archive";
export const ARCHIVE_SCHEMA_VERSION = 1;
export const MAX_ARCHIVE_BYTES = 25 * 1024 * 1024;
export const MAX_ARCHIVE_RECORDS = 10_000;

const ENVELOPE_FIELDS = new Set(["format", "schemaVersion", "exportedAt", "records"]);
const RECORD_FIELDS = new Set([
  "id", "type", "title", "body", "occurredAt", "createdAt", "updatedAt", "tags", "attachmentIds"
]);
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function issue(path, message) {
  return { path, message };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCanonicalUtc(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function hasOnlyFields(value, allowed) {
  return Object.keys(value).every(key => allowed.has(key));
}

function byteLength(value) {
  return new TextEncoder().encode(value).byteLength;
}

/**
 * Validate an untrusted portable archive without mutating it.
 * Version 1 deliberately excludes attachments and record-history payloads.
 */
export function validateArchive(input, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (!isObject(input)) {
    return { ok: false, issues: [issue("$", "Archive must be a JSON object.")] };
  }
  if (!hasOnlyFields(input, ENVELOPE_FIELDS)) {
    return { ok: false, issues: [issue("$", "Archive contains unknown top-level fields.")] };
  }
  if (input.format !== ARCHIVE_FORMAT) {
    return { ok: false, issues: [issue("format", "Unsupported archive format.")] };
  }
  if (input.schemaVersion !== ARCHIVE_SCHEMA_VERSION) {
    return { ok: false, issues: [issue("schemaVersion", "Unsupported archive schema version.")] };
  }
  if (!isCanonicalUtc(input.exportedAt)) {
    return { ok: false, issues: [issue("exportedAt", "Export time must be canonical UTC with millisecond precision.")] };
  }
  if (!Array.isArray(input.records)) {
    return { ok: false, issues: [issue("records", "Records must be an array.")] };
  }
  if (input.records.length > MAX_ARCHIVE_RECORDS) {
    return { ok: false, issues: [issue("records", `At most ${MAX_ARCHIVE_RECORDS} records are allowed.`)] };
  }

  const records = [];
  const ids = new Set();
  for (let index = 0; index < input.records.length; index += 1) {
    const candidate = input.records[index];
    if (!isObject(candidate) || !hasOnlyFields(candidate, RECORD_FIELDS)) {
      return { ok: false, issues: [issue(`records[${index}]`, "Record must be an object containing only recognized fields.")] };
    }
    const checked = validateRecord(candidate);
    if (!checked.ok) {
      return {
        ok: false,
        issues: checked.issues.map(item => issue(`records[${index}].${item.path}`, item.message))
      };
    }
    if (ids.has(checked.value.id)) {
      return { ok: false, issues: [issue(`records[${index}].id`, "Record IDs must be unique within an archive.")] };
    }
    ids.add(checked.value.id);
    records.push(checked.value);
  }

  const archive = {
    format: ARCHIVE_FORMAT,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: input.exportedAt,
    records
  };
  const json = JSON.stringify(archive, null, 2) + "\n";
  if (byteLength(json) > maxBytes) {
    return { ok: false, issues: [issue("$", "Archive exceeds the configured size limit.")] };
  }
  return { ok: true, value: archive };
}

/** Parse and validate UTF-8 JSON text before any persistence operation is attempted. */
export function parseArchive(text, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (typeof text !== "string") {
    return { ok: false, issues: [issue("$", "Archive input must be text.")] };
  }
  if (byteLength(text) > maxBytes) {
    return { ok: false, issues: [issue("$", "Archive exceeds the configured size limit.")] };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, issues: [issue("$", "Archive is not valid JSON.")] };
  }
  return validateArchive(parsed, { maxBytes });
}

/** Build a portable JSON document from one detached, consistent storage snapshot. */
export function serializeArchive(snapshot, { clock = () => new Date(), maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (!snapshot || !Array.isArray(snapshot.records)) {
    return { ok: false, error: { code: "INVALID_SNAPSHOT", message: "A valid archive snapshot is required." } };
  }
  const now = clock();
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) {
    return { ok: false, error: { code: "INVALID_CLOCK", message: "Export clock must return a valid date." } };
  }
  const checked = validateArchive({
    format: ARCHIVE_FORMAT,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: date.toISOString(),
    records: snapshot.records
  }, { maxBytes });
  if (!checked.ok) {
    return { ok: false, error: { code: "INVALID_SNAPSHOT", message: "Snapshot cannot be represented as a portable archive.", details: checked.issues } };
  }
  const text = JSON.stringify(checked.value, null, 2) + "\n";
  if (byteLength(text) > maxBytes) {
    return { ok: false, error: { code: "ARCHIVE_TOO_LARGE", message: "Archive exceeds the configured size limit." } };
  }
  return { ok: true, text, archive: checked.value };
}
