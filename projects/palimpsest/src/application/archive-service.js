import { isRecordId, validateChanges, validateRecord } from "../domain/record.js";

function invalidId() {
  return { ok: false, error: { code: "INVALID_ID", message: "Use the exact string ID from the snapshot." } };
}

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

  async function exportSnapshot() {
    return typeof storage.exportSnapshot === "function" ? storage.exportSnapshot() : snapshot();
  }

  async function readForEdit(id) {
    if (typeof storage.readRecord === "function") return storage.readRecord(id);
    const { records, revision } = await snapshot();
    return { revision, record: records.find(item => item.id === id) };
  }

  async function create(record, expectedRevision) {
    const checked = validateRecord(record);
    if (!checked.ok) {
      return { ok: false, error: { code: "VALIDATION_FAILED", message: "Record validation failed.", details: checked.issues } };
    }
    return storage.commit({ type: "create", record: checked.value }, expectedRevision);
  }

  async function revise(id, changes, expectedRevision) {
    if (!isRecordId(id)) return invalidId();
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      return { ok: false, error: { code: "INVALID_REVISION", message: "A valid snapshot revision is required." } };
    }
    const patch = validateChanges(changes);
    if (!patch.ok) return patch;
    let current;
    try {
      current = await readForEdit(id);
    } catch (error) {
      return { ok: false, error: { code: "READ_FAILED", message: "Could not read the archive.", cause: String(error) } };
    }
    if (current.revision !== expectedRevision) {
      return { ok: false, error: { code: "STALE_STATE", message: "The archive changed. Read the latest snapshot before writing." } };
    }
    const existing = current.record;
    if (!existing) {
      return { ok: false, error: { code: "NOT_FOUND", message: "The requested record does not exist." } };
    }

    const checked = validateRecord({ ...existing, ...patch.value, id });
    if (!checked.ok) {
      return { ok: false, error: { code: "VALIDATION_FAILED", message: "Record validation failed.", details: checked.issues } };
    }
    return storage.commit({ type: "put", record: checked.value }, expectedRevision);
  }

  async function remove(id, expectedRevision) {
    if (!isRecordId(id)) return invalidId();
    return storage.commit({ type: "remove", id }, expectedRevision);
  }

  return Object.freeze({ snapshot, exportSnapshot, create, revise, remove });
}
