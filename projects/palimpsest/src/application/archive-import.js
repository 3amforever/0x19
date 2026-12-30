import { MAX_ARCHIVE_BYTES, parseArchive, serializeArchive } from "../archive/portable-archive.js";

function failure(code, message, details) {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}

async function decode(source) {
  if (typeof source === "string") return { ok: true, text: source };
  if (typeof Blob === "undefined" || !(source instanceof Blob)) {
    return failure("INVALID_INPUT", "Select a UTF-8 archive file or supply JSON text.");
  }
  if (source.size > MAX_ARCHIVE_BYTES) {
    return failure("ARCHIVE_TOO_LARGE", "Archive exceeds the configured size limit.");
  }
  let buffer;
  try {
    buffer = await source.arrayBuffer();
  } catch {
    return failure("FILE_READ_FAILED", "Could not read the selected file.");
  }
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(buffer) };
  } catch {
    return failure("INVALID_ENCODING", "The selected file is not valid UTF-8.");
  }
}

function summarize(current, incoming, revision) {
  // Both lists have passed the same v1 normalization, including field order.
  const prior = new Map(current.map(row => [row.id, row]));
  let added = 0, updated = 0, unchanged = 0, attachmentReferences = 0;
  for (const row of incoming.records) {
    const previous = prior.get(row.id);
    if (!previous) added++;
    else if (JSON.stringify(previous) === JSON.stringify(row)) unchanged++;
    else updated++;
    attachmentReferences += row.attachmentIds.length;
  }
  return Object.freeze({
    schemaVersion: incoming.schemaVersion, exportedAt: incoming.exportedAt, expectedRevision: revision,
    currentCount: current.length, incomingCount: incoming.records.length,
    added, updated, unchanged, removed: current.length - updated - unchanged, attachmentReferences,
    clearsArchive: current.length > 0 && incoming.records.length === 0,
    replacesBackup: current.length > 0 && (unchanged !== current.length || added !== 0)
  });
}

export function createImportOperations(storage, clock) {
  // Only the original preview object issued by this service can confirm its private payload.
  const pending = new WeakMap();

  async function preflightImport(source) {
    const decoded = await decode(source);
    if (!decoded.ok) return decoded;
    const parsed = parseArchive(decoded.text);
    if (!parsed.ok) return failure(parsed.code, parsed.issues[0].message, parsed.issues);
    if (typeof storage.replaceArchive !== "function" || typeof storage.readImportBackup !== "function") {
      return failure("IMPORT_UNSUPPORTED", "This storage adapter cannot replace an archive atomically.");
    }

    let current;
    try {
      current = await storage.readSnapshot();
    } catch {
      return failure("IMPORT_READ_FAILED", "Could not read the current archive.");
    }
    if (!Number.isSafeInteger(current?.revision) || current.revision < 0) {
      return failure("INVALID_REVISION", "The current archive revision is invalid.");
    }
    if (current.revision === Number.MAX_SAFE_INTEGER) {
      return failure("REVISION_EXHAUSTED", "The revision cannot be incremented safely.");
    }
    let backup;
    try {
      backup = serializeArchive(current, { clock });
    } catch {
      return failure("BACKUP_FAILED", "Could not prepare a backup of the current archive.");
    }
    if (!backup.ok) {
      return failure("BACKUP_FAILED", "The current archive cannot be backed up as v1.", backup.error);
    }
    const preview = summarize(backup.archive.records, parsed.value, current.revision);
    pending.set(preview, { archive: parsed.value, backupText: backup.text });
    return { ok: true, preview };
  }

  async function replaceFromImport(preview, options = {}) {
    const plan = pending.get(preview);
    if (!plan) return failure("INVALID_PREVIEW", "Run preflight again before replacing the archive.");
    if (options?.confirm !== true) {
      return failure("CONFIRMATION_REQUIRED", "Review and explicitly confirm replacement.");
    }
    if (preview.clearsArchive && options.confirmEmpty !== true) {
      return failure("EMPTY_CONFIRMATION_REQUIRED", "Explicitly confirm removal of every current record.");
    }
    pending.delete(preview);
    try {
      return await storage.replaceArchive(plan.archive, preview.expectedRevision, {
        backupText: plan.backupText, confirm: true, confirmEmpty: preview.clearsArchive
      });
    } catch {
      return failure("IMPORT_FAILED", "Check the current snapshot before retrying the import.");
    }
  }

  async function readImportBackup() {
    if (typeof storage.readImportBackup !== "function") {
      return failure("IMPORT_UNSUPPORTED", "This adapter does not support import backups.");
    }
    try {
      const backup = await storage.readImportBackup();
      if (backup === undefined) return failure("NO_BACKUP", "No pre-import backup is available.");
      if (!Number.isSafeInteger(backup?.revision) || backup.revision < 0 || !parseArchive(backup.text).ok) {
        return failure("INVALID_BACKUP", "The saved import backup is invalid.");
      }
      return { ok: true, revision: backup.revision, text: backup.text };
    } catch {
      return failure("BACKUP_READ_FAILED", "Could not read the import backup.");
    }
  }

  function cancelImport(preview) {
    return pending.delete(preview);
  }

  return Object.freeze({ preflightImport, cancelImport, replaceFromImport, readImportBackup });
}
