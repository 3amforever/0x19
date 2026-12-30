import { validateRecord } from "./record.js";

function failure(code, message, details = undefined) {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}

/**
 * Pure in-memory domain store.
 * This module deliberately knows nothing about IndexedDB or browser APIs.
 */
export function createArchiveStore(initialRecords = []) {
  if (!Array.isArray(initialRecords)) {
    throw new TypeError("Initial records must be an array.");
  }

  const records = new Map();
  for (const candidate of initialRecords) {
    const checked = validateRecord(candidate);
    if (!checked.ok) throw new TypeError("Initial archive contains an invalid record.");
    if (records.has(checked.value.id)) throw new TypeError("Initial archive contains duplicate record IDs.");
    records.set(checked.value.id, checked.value);
  }

  let revision = 0;

  function snapshot() {
    return {
      revision,
      records: [...records.values()].map((record) => structuredClone(record))
    };
  }

  function create(candidate, expectedRevision = revision) {
    if (expectedRevision !== revision) {
      return failure("STALE_STATE", "The archive changed. Read the latest snapshot before writing.");
    }

    const checked = validateRecord(candidate);
    if (!checked.ok) return failure("VALIDATION_FAILED", "Record validation failed.", checked.issues);
    if (records.has(checked.value.id)) {
      return failure("DUPLICATE_ID", "A record with this ID already exists.");
    }

    records.set(checked.value.id, checked.value);
    revision += 1;
    return { ok: true, revision, record: structuredClone(checked.value) };
  }

  function revise(id, changes, expectedRevision = revision) {
    if (expectedRevision !== revision) {
      return failure("STALE_STATE", "The archive changed. Read the latest snapshot before writing.");
    }
    if (!records.has(id)) return failure("NOT_FOUND", "The requested record does not exist.");
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
      return failure("INVALID_COMMAND", "Changes must be an object.");
    }
    if ("id" in changes) return failure("IMMUTABLE_ID", "Record IDs cannot be changed.");

    const current = records.get(id);
    const checked = validateRecord({ ...current, ...changes, id });
    if (!checked.ok) return failure("VALIDATION_FAILED", "Record validation failed.", checked.issues);

    records.set(id, checked.value);
    revision += 1;
    return { ok: true, revision, record: structuredClone(checked.value) };
  }

  function remove(id, expectedRevision = revision) {
    if (expectedRevision !== revision) {
      return failure("STALE_STATE", "The archive changed. Read the latest snapshot before writing.");
    }
    if (!records.has(id)) return failure("NOT_FOUND", "The requested record does not exist.");

    records.delete(id);
    revision += 1;
    return { ok: true, revision, id };
  }

  return Object.freeze({ snapshot, create, revise, remove });
}
