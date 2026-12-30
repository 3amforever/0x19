# Roadmap

This roadmap describes intended milestones. Completion will be recorded only after implementation and validation.

## Phase 0 — Design

- [x] Establish project scope and non-goals.
- [x] Draft the initial architecture.
- [x] Draft the proposed archive and record model.
- [x] Record the local-first architectural decision.
- [x] Define timestamp storage and display semantics in [ADR 0002](docs/decisions/0002-timestamp-storage-and-display.md).
- [x] Define the storage prototype acceptance plan.
- [x] Prototype persistence transaction behavior and [record local results](docs/implementation/storage-checks.md).
- [ ] Decide the initial supported browser matrix.

## Phase 1 — Domain core

- [ ] Define typed record and revision contracts.
- [ ] Normalize accepted timestamp inputs to canonical UTC.
- [ ] Generate creation and update timestamps in application services.
- [ ] Implement deterministic domain operations.
- [ ] Add unit tests for invalid and boundary inputs, including timestamp offsets.

## Phase 2 — Persistence

- [x] Implement the IndexedDB record adapter for the prototype.
- [x] Verify transaction completion and rollback in the tested browsers.
- [x] Reject stale writes across two tabs.
- [x] Test reload, unavailable storage and quota refusal.
- [ ] Verify saved, stale and unsaved states in the future UI.

## Phase 3 — Portable archives

- [ ] Implement versioned JSON export.
- [ ] Implement strict import validation.
- [ ] Add migration infrastructure.
- [ ] Test malformed, oversized, and unsupported archives.
- [ ] Add backup-before-replacement workflow.

## Phase 4 — Timeline interface

- [ ] Build chronological browsing.
- [ ] Add type and tag filters.
- [ ] Add record creation and editing.
- [ ] Format timestamps in the viewer's local time zone.
- [ ] Provide accessible keyboard navigation and status feedback.

## Phase 5 — History and recovery

- [ ] Store record revisions.
- [ ] Display revision history.
- [ ] Implement restore with confirmation.
- [ ] Test recovery and history consistency.

## Release criteria

A milestone is not complete because the interface appears to work. It requires documented behavior, passing relevant tests, known limitations, and a review of failure paths.
