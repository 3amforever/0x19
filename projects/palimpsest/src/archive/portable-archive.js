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

function invalid(code, path, message) {
  return { ok: false, code, issues: [issue(path, message)] };
}

function tooLarge() {
  return invalid("ARCHIVE_TOO_LARGE", "$", "Archive exceeds the configured size limit.");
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
function checkArchive(input, maxBytes) {
  if (!isObject(input)) {
    return invalid("INVALID_ENVELOPE", "$", "Archive must be a JSON object.");
  }
  if (input.format !== ARCHIVE_FORMAT) {
    return invalid("UNSUPPORTED_FORMAT", "format", "Unsupported archive format.");
  }
  if (input.schemaVersion !== ARCHIVE_SCHEMA_VERSION) {
    return invalid("UNSUPPORTED_VERSION", "schemaVersion", "Unsupported archive schema version.");
  }
  if (!hasOnlyFields(input, ENVELOPE_FIELDS)) {
    return invalid("UNKNOWN_FIELD", "$", "Archive contains unknown top-level fields.");
  }
  if (!isCanonicalUtc(input.exportedAt)) {
    return invalid("INVALID_EXPORTED_AT", "exportedAt", "Export time must be canonical UTC with millisecond precision.");
  }
  if (!Array.isArray(input.records)) {
    return invalid("INVALID_ENVELOPE", "records", "Records must be an array.");
  }
  if (input.records.length > MAX_ARCHIVE_RECORDS) {
    return invalid("TOO_MANY_RECORDS", "records", `At most ${MAX_ARCHIVE_RECORDS} records are allowed.`);
  }

  const records = [];
  const ids = new Set();
  for (let index = 0; index < input.records.length; index += 1) {
    const candidate = input.records[index];
    if (!isObject(candidate)) {
      return invalid("INVALID_RECORD", `records[${index}]`, "Record must be an object.");
    }
    if (!hasOnlyFields(candidate, RECORD_FIELDS)) {
      return invalid("UNKNOWN_FIELD", `records[${index}]`, "Record contains unknown fields.");
    }
    const checked = validateRecord(candidate);
    if (!checked.ok) {
      return {
        ok: false,
        code: "INVALID_RECORD",
        issues: checked.issues.map(item => issue(`records[${index}].${item.path}`, item.message))
      };
    }
    if (ids.has(checked.value.id)) {
      return invalid("DUPLICATE_ID", `records[${index}].id`, "Record IDs must be unique within an archive.");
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
  const text = JSON.stringify(archive, null, 2) + "\n";
  if (text.length > maxBytes || byteLength(text) > maxBytes) return tooLarge();
  return { ok: true, value: archive, text };
}

export function validateArchive(input, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  const checked = checkArchive(input, maxBytes);
  return checked.ok ? { ok: true, value: checked.value } : checked;
}

/** Parse and validate UTF-8 JSON text before any persistence operation is attempted. */
export function parseArchive(text, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (typeof text !== "string") {
    return invalid("INVALID_INPUT", "$", "Archive input must be text.");
  }
  if (text.length > maxBytes || byteLength(text) > maxBytes) return tooLarge();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return invalid("INVALID_JSON", "$", "Archive is not valid JSON.");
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
  const checked = checkArchive({
    format: ARCHIVE_FORMAT,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: date.toISOString(),
    records: snapshot.records
  }, maxBytes);
  if (!checked.ok) {
    if (checked.code === "ARCHIVE_TOO_LARGE" || checked.code === "TOO_MANY_RECORDS") {
      return { ok: false, error: { code: checked.code, message: checked.issues[0].message, details: checked.issues } };
    }
    return { ok: false, error: { code: "INVALID_SNAPSHOT", message: "Snapshot cannot be represented as a portable archive.", details: checked.issues } };
  }
  return { ok: true, text: checked.text, archive: checked.value };
}
