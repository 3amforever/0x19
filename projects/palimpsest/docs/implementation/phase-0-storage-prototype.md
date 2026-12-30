# Phase 0 — Storage Prototype Plan

**Status** · Original acceptance plan. See [local prototype results](storage-checks.md).
**Project:** Palimpsest  
**Maintainer feedback / support contact:** Yuu

## 1. Purpose

Validate the riskiest part of the first browser implementation before building the timeline UI: whether the persistence adapter can provide predictable, atomic state changes and detect stale writes from another tab.

This document defines the acceptance criteria. The separate results document records the tested scope.

## 2. Scope

The prototype should answer four questions:

1. Can a command validate and persist a complete state change as one transaction?
2. Does the application wait for transaction completion before showing a change as saved?
3. Can a second tab detect that its view is stale instead of silently overwriting newer data?
4. After a failed or interrupted write, does a fresh read return the last committed state?

Out of scope: attachments, cloud sync, encryption, multi-user collaboration, full revision UI, and production data migration.

## 3. Minimal storage contract

The application layer should depend on a small interface rather than directly on IndexedDB.

Proposed operations:

| Operation | Expected behavior |
| --- | --- |
| `readSnapshot()` | Return a consistent snapshot and its revision token |
| `commit(command, expectedToken)` | Validate the expected token and commit the complete change atomically |
| `exportSnapshot()` | Return a consistent, read-only snapshot |
| `close()` | Release resources and listeners cleanly |

The exact TypeScript types are intentionally deferred until the prototype proves the required behavior.

### Revision token

Each successful commit should advance a monotonically increasing store revision, or use an equivalent transactionally maintained token.

A write must include the token from the snapshot on which it was based. If the stored token has changed, the adapter should reject the write with a recognizable stale-state result. It must not silently retry by overwriting the newer state.

## 4. Required outcomes

- A successful commit resolves only after the database transaction completes.
- A validation error performs no write.
- A transaction abort performs no partial write.
- A stale token produces a conflict result and preserves the newer committed state.
- A read after reload returns the last committed state.
- The UI changes to a saved state only after a successful commit result.
- A failed commit leaves the visible state marked unsaved or stale and offers a clear next action.
- No fallback to localStorage or in-memory-only persistence is allowed unless a separate, explicit design decision defines that behavior.

## 5. Prototype test matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| S-01 | Create one valid record | Record persists and is readable after reload |
| S-02 | Submit an invalid record | Validation fails; stored state is unchanged |
| S-03 | Abort a transaction during a write | No partial state is visible |
| S-04 | Open the same archive in two tabs | Both tabs can read the same initial revision |
| S-05 | Tab A commits a change | Store revision advances |
| S-06 | Tab B commits using its old token | Write is rejected as stale; A's change remains |
| S-07 | Tab B refreshes and retries intentionally | New snapshot is read; a new command can commit |
| S-08 | Export while records exist | Export reflects one consistent snapshot |
| S-09 | Close and reopen the database | Last committed state remains available |
| S-10 | Storage is unavailable or quota is exceeded | Clear error; no false success state |

The tests should use synthetic fixtures only. They must not require or import anyone's personal archive.

## 6. Browser and environment notes

IndexedDB behavior and browser storage policies vary by environment. Before implementation, choose an explicit first test matrix and record browser name, version, operating system, and test date with results.

The first matrix should cover at least one current Chromium-based desktop browser. Additional browsers should be added only when they can be tested reliably. A passing result in one browser must not be described as universal compatibility.

## 7. Implementation sequence

1. Define the minimal domain types and storage result types.
2. Build the IndexedDB adapter behind the proposed interface.
3. Add transaction completion and abort handling.
4. Add the revision-token conflict check inside the same transaction boundary as the write.
5. Write the S-01 through S-10 tests using synthetic data.
6. Record actual results, browser versions, and known limitations.
7. Only then update the roadmap from planned to completed.

## 8. Exit criteria

This spike is complete only when:

- The interface and error semantics are documented.
- All applicable tests in the matrix have reproducible results.
- Stale-write behavior is demonstrated with two independent tabs.
- Failed writes are shown not to mutate the committed snapshot.
- The tested environment and limitations are recorded.

A design document, code that merely compiles, or a single-tab happy-path demo is not sufficient evidence.

## 9. Feedback

For project feedback or support, use the maintainer name **Yuu**. Do not include private relationship details or personal archive contents in public project materials.
