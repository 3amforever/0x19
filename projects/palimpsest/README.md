# Palimpsest

**A local-first archive for records, timelines, and change history.**

Palimpsest is an open-source project exploring a dependable way to collect, organize, inspect, and preserve personal or project records over time.

Its central design goal is simple: users should be able to understand their data, keep control of it, move it between environments, and recover from mistakes without depending on a hosted account.

> Status: Design phase · Not yet ready for production use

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
│   └── decisions/
│       └── 0001-local-first.md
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

The project is in the design phase. The documents in this directory describe intended behavior, not completed functionality. No production-readiness or data-loss-prevention guarantee is made at this stage.

## Credits

Project direction and implementation: 0x19 contributors.
