# Storage prototype checks

Validation record · 2026-12-30 · Follow-up to [the acceptance plan](phase-0-storage-prototype.md)[^authors]

## Tested scope

The baseline is 0x19 commit `073bb313cccb135129743c7fbb84ef67598fb205` plus the storage reliability and follow-up patches. All test data is synthetic. The browser checks use two independent pages in one isolated context, the native IndexedDB engine and local modules served through Playwright request interception. They require no account or remote archive.

| Environment | Result |
| --- | --- |
| Windows 10.0.19045, Node.js 22.24.0, npm 10.9.9 | 28 unit tests passed in the earlier local run |
| Chrome 159.0.8154.113, Playwright 1.62.1 | 14 groups passed in the earlier local run |
| Edge 159.0.4402.78, Playwright 1.62.1 | 14 groups passed in the earlier local run |
| GitHub Actions, Ubuntu 26.04, Node.js 22.24.0 | 30 domain tests passed on 2026-12-30 |

The browser runs were headless and both use Chromium. They do not establish support for other browser engines. The latest hosted CI run validates the Node domain suite; it does not rerun the Playwright browser checks.

Latest hosted run: [Palimpsest tests — 30 passed](https://github.com/3amforever/0x19/actions/runs/52698260052).

## Reproduce

Start in `projects/palimpsest` with Node 22, npm and local Chrome or Edge. The root package has no runtime dependencies. Browser test dependencies are locked separately in `checks`.

```sh
npm test
cd checks
npm ci --ignore-scripts
cd ..
node checks/indexeddb.cjs
```

Chrome is the default. In PowerShell, set `$env:BROWSER_CHANNEL = "msedge"` before running the last command to use Edge. The quota check launches a new isolated browser and sets a 200,000-byte origin quota before opening IndexedDB. It verifies a successful seed write, a refused larger write and an unchanged second-tab snapshot. It does not fill the physical disk.

## Storage contract

- `readSnapshot()` reads records and the archive revision in one read-only transaction. `exportSnapshot()` has the same shape and isolation. The caller owns the returned copy. Editing it cannot modify the database. A snapshot contains no history, schema envelope or attachments beyond record references.
- `readRecord(id)` reads the selected row and revision together. A missing record returns undefined for the row. A bounded key lookup distinguishes an empty archive from missing revision metadata. Older adapters can use the service's snapshot path.
- `commit(command, expectedRevision)` checks the token again inside the write transaction. Success is reported after completion. All callers must keep the draft until success. The revision is a conflict token, not a restore point.
- `close()` releases the connection. A version change closes an old connection. Reopen it and read fresh state before making a new decision about a pending draft.

| Outcome | Caller action |
| --- | --- |
| INVALID_ID, IMMUTABLE_FIELD, INVALID_COMMAND, VALIDATION_FAILED | Fix the input. Use an exact saved ID. Empty edits and unknown edit fields are rejected. |
| STALE_STATE, DUPLICATE_ID, NOT_FOUND | Keep the draft, reload and let the caller reconcile it. Never overwrite automatically. |
| INVALID_REVISION, REVISION_EXHAUSTED | Check the supplied token. Preserve the original database if its metadata is inconsistent. |
| QUOTA_EXCEEDED | Keep the draft, free storage space and explicitly retry. |
| CLOSED, READ_FAILED, TRANSACTION_FAILED | Show the failed state, reopen if necessary and verify the last saved snapshot. |

Opening and direct reads reject on failure. Service edits convert failed reads to READ_FAILED. An empty archive with no revision key starts at zero for compatibility. It cannot be distinguished from an empty archive that lost its metadata.

## Acceptance evidence

| ID | Assertion in the browser checks |
| --- | --- |
| S-01 | A valid record survives a new page load. Success follows transaction completion. |
| S-02 | Rejected input leaves records and revision unchanged. A key range cannot delete multiple rows. |
| S-03 | An abort after add succeeds rolls back the row and revision. A rejected read has no stray unhandled rejection. |
| S-04 | Two independent pages see the same initial version. |
| S-05 | A successful write advances the token. |
| S-06 | A stale write fails. Competing edits have exactly one winner. |
| S-07 | An explicit retry after a fresh read succeeds. |
| S-08 | The exported snapshot is detached. A concurrent export matches one complete revision. |
| S-09 | Close and reopen preserve the last committed state. |
| S-10 | Unavailable storage fails explicitly. A browser-enforced quota refusal leaves the original record and revision intact. |

Additional checks cover malformed metadata, blocked upgrades, captured delete targets and editing without scanning record bodies. See the [separate import checks](archive-import.md) for portable files and replacement recovery. UI messaging, history, physical disk failure and browser crashes remain outside this evidence.

[^authors]: Original implementation by Ken. Feedback by Yuu. Follow-up implementation, test automation and local verification by Mechanist.
