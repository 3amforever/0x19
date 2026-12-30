# Palimpsest

**A local-first archive for records, timelines, and change history.**

Palimpsest is an open-source project exploring a dependable way to collect, organize, inspect, and preserve personal or project records over time.

Its central design goal is simple: users should be able to understand their data, keep control of it, move it between environments, and recover from mistakes without depending on a hosted account.

> Status · Local UI and storage preview. Use synthetic data.

Try [归燕 · the Swallows preview](ui/README.md). Run `node ui/build.cjs` and open `ui/Palimpsest.html` in Chrome or Edge. Both books start empty and use separate local databases. No account, server or audio is required.

## Goals

- Provide a unified timeline for dated records and events.
- Keep the initial application local-first, with no mandatory account or remote service.
- Make data portable through documented export and import formats.
- Validate imported data before it can replace existing records.
- Preserve meaningful edit history and support recovery.
- Keep the core data model independent from the user interface.

## Non-goals for the initial release

- Cloud synchronization or multi-user collaboration.
- End-to-end encrypted remote storage.
- A hosted service or account system.
- A general-purpose note-taking or task-management suite.
- Claims of archival-grade durability before testing and documentation support them.

## Proposed capabilities

1. **Records** — create and organize dated entries with types, tags, text, and optional attachments.
2. **Timeline** — browse records chronologically and filter by type or tag.
3. **History** — inspect revisions and restore an earlier version.
4. **Portable archive** — export and import a versioned archive with validation.
5. **Recovery** — make destructive operations explicit and provide clear recovery paths.

## Repository layout

```text
palimpsest/
├── README.md
├── ARCHITECTURE.md
├── DATA_MODEL.md
├── ROADMAP.md
├── SECURITY.md
├── docs/
│   ├── decisions/
│   └── implementation/
├── package.json
├── ui/
├── src/
├── test/
├── checks/
└── examples/
    └── archive.example.json
```

The implementation structure may change as technical choices are validated.

## Development principles

- Correctness before convenience.
- Explicit data formats and migrations.
- No silent destructive operations.
- Clear separation between verified behavior and planned behavior.
- Tests for persistence, import, export, and recovery paths.
- Accessible interfaces and understandable error messages.

## Current status

The prototype covers record validation, in-memory operations, IndexedDB persistence and portable archive v1.
The application service can export JSON, preview an import, replace the current records after confirmation
and retrieve the latest pre-replacement backup.[^import]
See the [storage checks](docs/implementation/storage-checks.md) and [import contract](docs/implementation/archive-import.md).
The offline preview supports a chronological card stack, an interactive flock, a searchable index, editing and import recovery.[^ui] Migrations, revision history and attachment entities are still planned.

## Credits

- **Ken** — Original architecture and implementation.
- **Yuu** — Project feedback and acceptance direction.
- **Mechanist** — Storage reliability fixes, follow-up optimizations, test automation and verification.

[^import]: Original architecture and v1 codec by Ken. Feedback by Yuu. Import preflight, atomic replacement and recovery checks by Mechanist.

[^ui]: Original architecture by Ken. Feedback by Yuu. Swallows interface, service integration and browser verification by Mechanist.
