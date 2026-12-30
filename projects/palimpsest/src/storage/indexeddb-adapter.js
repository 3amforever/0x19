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
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed."));
  });
}

function openDatabase(indexedDB, name, version) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(META_STORE)) {
        database.createObjectStore(META_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the archive database."));
    request.onblocked = () => reject(new Error("Database upgrade is blocked by another open tab."));
  });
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

  function assertOpen() {
    if (closed) throw new Error("The archive database is closed.");
  }

  async function readSnapshot() {
    assertOpen();
    const transaction = database.transaction([RECORD_STORE, META_STORE], "readonly");
    const done = transactionResult(transaction);
    const recordsRequest = requestResult(transaction.objectStore(RECORD_STORE).getAll());
    const revisionRequest = requestResult(transaction.objectStore(META_STORE).get(REVISION_KEY));
    const [records, storedRevision] = await Promise.all([recordsRequest, revisionRequest]);
    await done;

    return {
      revision: Number.isSafeInteger(storedRevision) && storedRevision >= 0 ? storedRevision : 0,
      records
    };
  }

  async function commit(command, expectedRevision) {
    assertOpen();

    if (!command || typeof command !== "object" || Array.isArray(command)) {
      return storageError("INVALID_COMMAND", "A valid archive command is required.");
    }
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      return storageError("INVALID_REVISION", "A valid snapshot revision is required.");
    }

    let transaction;
    try {
      transaction = database.transaction([RECORD_STORE, META_STORE], "readwrite");
    } catch (error) {
      return storageError("TRANSACTION_FAILED", "Could not start a write transaction.", error);
    }

    const done = transactionResult(transaction);
    const records = transaction.objectStore(RECORD_STORE);
    const meta = transaction.objectStore(META_STORE);

    try {
      const storedRevision = await requestResult(meta.get(REVISION_KEY));
      const currentRevision = Number.isSafeInteger(storedRevision) && storedRevision >= 0 ? storedRevision : 0;

      if (currentRevision !== expectedRevision) {
        transaction.abort();
        try { await done; } catch { /* Expected abort for stale state. */ }
        return storageError("STALE_STATE", "The archive changed. Read the latest snapshot before writing.");
      }

      if (command.type === "create") {
        const existing = await requestResult(records.get(command.record?.id));
        if (existing) {
          transaction.abort();
          try { await done; } catch { /* Expected abort. */ }
          return storageError("DUPLICATE_ID", "A record with this ID already exists.");
        }
        records.add(command.record);
      } else if (command.type === "put") {
        const existing = await requestResult(records.get(command.record?.id));
        if (!existing) {
          transaction.abort();
          try { await done; } catch { /* Expected abort. */ }
          return storageError("NOT_FOUND", "The record to update does not exist.");
        }
        records.put(command.record);
      } else if (command.type === "remove") {
        const existing = await requestResult(records.get(command.id));
        if (!existing) {
          transaction.abort();
          try { await done; } catch { /* Expected abort. */ }
          return storageError("NOT_FOUND", "The record to remove does not exist.");
        }
        records.delete(command.id);
      } else {
        transaction.abort();
        try { await done; } catch { /* Expected abort. */ }
        return storageError("INVALID_COMMAND", "Unsupported archive command.");
      }

      const nextRevision = currentRevision + 1;
      meta.put(nextRevision, REVISION_KEY);
      await done;
      return { ok: true, revision: nextRevision };
    } catch (error) {
      try { transaction.abort(); } catch { /* Transaction may already be inactive. */ }
      try { await done; } catch { /* Preserve the original failure. */ }
      return storageError("TRANSACTION_FAILED", "The archive change was not committed.", error);
    }
  }

  function close() {
    if (!closed) {
      closed = true;
      database.close();
    }
  }

  return Object.freeze({ readSnapshot, commit, close });
}
