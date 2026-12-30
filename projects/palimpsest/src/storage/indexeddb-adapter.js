import { isRecordId, validateRecord } from "../domain/record.js";

const DEFAULT_DATABASE = "palimpsest";
const DEFAULT_VERSION = 1;
const RECORD_STORE = "records";
const META_STORE = "meta";
const REVISION_KEY = "revision";

function storageError(code, message, cause = undefined) {
  return { ok: false, error: { code, message, ...(cause ? { cause: String(cause) } : {}) } };
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

function transactionResult(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted."));
    // A request error can bubble before rollback. Wait for the terminal abort event.
  });
}

function openDatabase(indexedDB, name, version) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);

    let blocked = false;
    request.onupgradeneeded = () => {
      if (blocked) {
        request.transaction.abort();
        return;
      }
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(META_STORE)) {
        database.createObjectStore(META_STORE);
      }
    };

    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open the archive database."));
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Database upgrade is blocked by another open tab."));
    };
  });
}

// getAll(key) distinguishes an absent key from a stored undefined value.
function parseRevision(values, empty) {
  if (!values.length && empty) return 0;
  const [revision] = values;
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new Error("Archive revision is missing or invalid.");
  }
  return revision;
}

/**
 * IndexedDB adapter with revision-token conflict detection.
 * All record changes and revision increments happen in one readwrite transaction.
 */
export async function createIndexedDbAdapter({
  indexedDB = globalThis.indexedDB,
  databaseName = DEFAULT_DATABASE,
  version = DEFAULT_VERSION
} = {}) {
  if (!indexedDB || typeof indexedDB.open !== "function") {
    throw new Error("IndexedDB is unavailable in this environment.");
  }

  const database = await openDatabase(indexedDB, databaseName, version);
  let closed = false;
  database.onversionchange = close;
  database.onclose = () => { closed = true; };

  function assertOpen() {
    if (closed) throw new Error("The archive database is closed.");
  }

  // Read a row or the whole archive together with its token. Never mix transactions.
  async function readState(id) {
    assertOpen();
    const transaction = database.transaction([RECORD_STORE, META_STORE], "readonly");
    const done = transactionResult(transaction);
    try {
      const store = transaction.objectStore(RECORD_STORE);
      const rows = id === undefined ? store.getAll() : store.get(id);
      const revisions = transaction.objectStore(META_STORE).getAll(REVISION_KEY);
      // A missing row does not imply an empty archive. Probe the first key without copying bodies.
      const first = id === undefined ? undefined : store.getAllKeys(undefined, 1);
      const [data, values, firstKeys] = await Promise.all([
        requestResult(rows), requestResult(revisions), first && requestResult(first), done
      ]);
      if (id === undefined) return { revision: parseRevision(values, data.length === 0), records: data };
      return { revision: parseRevision(values, firstKeys.length === 0), record: data };
    } catch (error) {
      await done.catch(() => {});
      throw error;
    }
  }

  function readSnapshot() {
    return readState();
  }

  async function readRecord(id) {
    if (!isRecordId(id)) throw new TypeError("Use the exact string ID from the snapshot.");
    return readState(id);
  }

  // This is a detached storage snapshot. File encoding belongs to a separate archive module.
  const exportSnapshot = readSnapshot;

  async function commit(command, expectedRevision) {
    if (closed) return storageError("CLOSED", "Reopen the archive database before writing.");

    if (!command || typeof command !== "object" || Array.isArray(command)) {
      return storageError("INVALID_COMMAND", "A valid archive command is required.");
    }
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      return storageError("INVALID_REVISION", "A valid snapshot revision is required.");
    }

    // Capture the command before any await. IndexedDB.delete also accepts key ranges.
    const { type } = command;
    let id;
    let record;
    if (type === "remove") {
      id = command.id;
    } else if (type === "create" || type === "put") {
      const candidate = command.record;
      const checked = validateRecord(candidate);
      if (!checked.ok) return storageError("VALIDATION_FAILED", "Record validation failed.");
      if (type === "put" && checked.value.id !== candidate.id) {
        return storageError("INVALID_ID", "Use the exact string ID from the snapshot.");
      }
      record = checked.value;
      id = record.id;
    } else {
      return storageError("INVALID_COMMAND", "Unsupported archive command.");
    }
    if (!isRecordId(id)) return storageError("INVALID_ID", "Use the exact string ID from the snapshot.");

    let transaction;
    try {
      transaction = database.transaction([RECORD_STORE, META_STORE], "readwrite");
    } catch (error) {
      return storageError("TRANSACTION_FAILED", "Could not start a write transaction.", error);
    }

    const done = transactionResult(transaction);
    async function cancel(code, message, cause) {
      try { transaction.abort(); } catch { /* Already inactive. */ }
      await done.catch(() => {});
      return storageError(code, message, cause);
    }

    try {
      const records = transaction.objectStore(RECORD_STORE);
      const meta = transaction.objectStore(META_STORE);
      const values = await requestResult(meta.getAll(REVISION_KEY));
      const empty = !values.length && (await requestResult(records.count())) === 0;
      let currentRevision;
      try {
        currentRevision = parseRevision(values, empty);
      } catch (error) {
        return cancel("INVALID_REVISION", error.message);
      }
      if (currentRevision !== expectedRevision) {
        return cancel("STALE_STATE", "The archive changed. Read the latest snapshot before writing.");
      }
      if (currentRevision === Number.MAX_SAFE_INTEGER) {
        return cancel("REVISION_EXHAUSTED", "The revision cannot be incremented safely.");
      }

      const exists = (await requestResult(records.getKey(id))) !== undefined;
      if (type === "create" && exists) {
        return cancel("DUPLICATE_ID", "A record with this ID already exists.");
      }
      if (type !== "create" && !exists) {
        return cancel("NOT_FOUND", "The requested record does not exist.");
      }

      if (type === "create") records.add(record);
      else if (type === "put") records.put(record);
      else records.delete(id);

      const nextRevision = currentRevision + 1;
      meta.put(nextRevision, REVISION_KEY);
      await done;
      return { ok: true, revision: nextRevision };
    } catch (error) {
      if (error?.name === "QuotaExceededError" || transaction.error?.name === "QuotaExceededError") {
        return cancel("QUOTA_EXCEEDED", "Archive not saved. Free storage space and retry.", error);
      }
      return cancel("TRANSACTION_FAILED", "The archive change was not committed.", error);
    }
  }

  function close() {
    if (!closed) {
      closed = true;
      database.close();
    }
  }

  return Object.freeze({ readSnapshot, readRecord, exportSnapshot, commit, close });
}
