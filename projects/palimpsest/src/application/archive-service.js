import { validateRecord } from "../domain/record.js";

/**
 * Application service: validates domain data before delegating atomic persistence.
 * It never updates a local "saved" state; callers must use the returned result.
 */
export function createArchiveService(storage) {
  if (!storage || typeof storage.readSnapshot !== "function" || typeof storage.commit !== "function") {
    throw new TypeError("A compatible persistence adapter is required.");
  }

  async function snapshot() {
    return storage.readSnapshot();
  }

  async function create(record, expectedRevision) {
    const checked = validateRecord(record);
    if (!checked.ok) {
      return { ok: false, error: { code: "VALIDATION_FAILED", message: "Record validation failed.", details: checked.issues } };
    }
    return storage.commit({ type: "create", record: checked.value }, expectedRevision);
  }

  async function revise(id, changes, expectedRevision) {
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
      return { ok: false, error: { code: "INVALID_COMMAND", message: "Changes must be an object." } };
    }
    if ("id" in changes) {
      return { ok: false, error: { code: "IMMUTABLE_ID", message: "Record IDs cannot be changed." } };
    }

    const current = await storage.readSnapshot();
    if (current.revision !== expectedRevision) {
      return { ok: false, error: { code: "STALE_STATE", message: "The archive changed. Read the latest snapshot before writing." } };
    }
    const existing = current.records.find((record) => record.id === id);
    if (!existing) {
      return { ok: false, error: { code: "NOT_FOUND", message: "The requested record does not exist." } };
    }

    const checked = validateRecord({ ...existing, ...changes, id });
    if (!checked.ok) {
      return { ok: false, error: { code: "VALIDATION_FAILED", message: "Record validation failed.", details: checked.issues } };
    }
    return storage.commit({ type: "put", record: checked.value }, expectedRevision);
  }

  async function remove(id, expectedRevision) {
    return storage.commit({ type: "remove", id }, expectedRevision);
  }

  return Object.freeze({ snapshot, create, revise, remove });
}
