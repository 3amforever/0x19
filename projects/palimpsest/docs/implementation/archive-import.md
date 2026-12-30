# Archive v1 import and recovery

This service replaces a complete record set. The prototype accepts a JSON string or a UTF-8 File or Blob. It does not merge records, open a file picker, import attachment bodies or restore revision history.[^credits]

## User interaction

1. Call `await service.preflightImport(source)`. Invalid input stops before reading the database. Valid input reads a consistent snapshot and checks that the old records can be backed up in v1.
2. Show the returned `preview` with the number of added, updated, unchanged and removed records. Display the source export time, attachment reference count and whether the single backup slot will be written. The slot lives in this browser. Offer a separate external export before replacing valuable data.
3. Retain the original preview object. To dismiss it, call `service.cancelImport(preview)`. Cancellation releases the pending data and does not interrupt a transaction already in progress.
4. Only after an explicit user action, call `await service.replaceFromImport(preview, { confirm: true })`. If `preview.clearsArchive` is true, obtain separate confirmation of full deletion and also pass `confirmEmpty: true`. Never derive either confirmation automatically from the preview.
5. On success, read a new snapshot. The local revision advances once. A confirmed attempt consumes the preview, including when storage rejects it. Re-run preflight before another attempt.

Previews are frozen, private to the service instance and bound to the checked records and revision. Reconstructed, expired or copied previews cannot confirm another import. Keep the preview with its original file selection and cancel it when the selection changes. A caller must still implement the interactive confirmation UI.

## Atomic replacement

The IndexedDB adapter validates the incoming envelope again and checks the live revision inside one read-write transaction over records and meta. It reproduces the old v1 backup from the current rows and compares it with the prepared backup. A nonempty prior state is backed up and read back before clearing records. The new rows are added, checked against the intended set by ID, and the revision increments. Success is reported only on transaction completion. All mutations roll back together on failure.

One previous nonempty data set is retained under `meta.lastImportBackup`. An identical import or a replacement into an empty archive preserves the previous backup. A later different replacement of a nonempty archive rotates the slot. Deleting an individual record does not erase a previously captured backup. Clearing browser data can remove both the live records and the backup. There is no separate remote copy.

To recover, call `await service.readImportBackup()`. Save its returned `text` externally if needed. Pass that text through the same preflight and explicit confirmation process. Recovery preserves historical timestamp instants and produces a new local revision.

## Error handling

Check `ok` before using a result. The service exposes stable `error.code` values and, for format errors, field paths in `error.details`. The codec continues to expose `issues` and now also returns a failure `code`.

| Codes | Recommended response |
| --- | --- |
| INVALID_INPUT, FILE_READ_FAILED, INVALID_ENCODING, INVALID_JSON | Select a readable UTF-8 JSON file. |
| UNSUPPORTED_FORMAT, UNSUPPORTED_VERSION, UNKNOWN_FIELD, INVALID_ENVELOPE, INVALID_EXPORTED_AT | Use a compatible v1 export. Do not discard unfamiliar data automatically. |
| INVALID_RECORD, DUPLICATE_ID | Inspect the reported field path. Duplicate checks use normalized IDs. |
| ARCHIVE_TOO_LARGE, TOO_MANY_RECORDS | Both the input and normalized JSON must fit 25 MiB. Up to 10,000 records are supported in this prototype. |
| IMPORT_UNSUPPORTED, IMPORT_READ_FAILED, CLOSED, INVALID_REVISION, REVISION_EXHAUSTED | Check storage availability and revision metadata. Never fall back to a series of individual writes. |
| BACKUP_FAILED, BACKUP_MISMATCH | Preserve the original data. Resolve the backup issue before replacement. |
| CONFIRMATION_REQUIRED, EMPTY_CONFIRMATION_REQUIRED | Await the required explicit user decision. |
| INVALID_PREVIEW, STALE_STATE | Re-read and review a fresh preview. |
| NO_CHANGES | The normalized records already match. Keep the current revision and backup. |
| QUOTA_EXCEEDED, VERIFY_FAILED, TRANSACTION_FAILED | The IndexedDB transaction did not commit. Preserve the input and inspect the current snapshot. |
| IMPORT_FAILED | An adapter threw unexpectedly. Recheck the committed state before retrying. |
| NO_BACKUP, INVALID_BACKUP, BACKUP_READ_FAILED | No usable recovery payload was returned. Check external copies. |

## Reproduction

From the project directory, run the following with Node 22 and local Chrome. Set BROWSER_CHANNEL to msedge to test Edge.

```sh
npm test
cd checks
npm ci --ignore-scripts
cd ..
npm run test:browser
```

The Node suite checks format errors, exact input limits, previews, clock preservation and confirmation. The browser suite covers the original storage scenarios and adds real IndexedDB replacement, backup recovery, a 10,000-row import, competing tabs, cancellation before commit by forced abort, deliberately corrupted readback and a browser-enforced quota refusal. All fixtures are synthetic. Browser checks run separately from the hosted Node workflow. The 25 MiB file limit bounds file size only. Parsing, normalization, backup and readback require additional working memory.

[^credits]: Original architecture and v1 archive format by Ken. Feedback by Yuu. Import workflow, adapter changes and verification by Mechanist.
