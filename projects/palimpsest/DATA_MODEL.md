# Data Model

This document describes a proposed initial model. Field names and constraints may change before the first stable schema is published.

## 1. Archive envelope

Every exported archive should identify its format and schema version.

```json
{
  "format": "palimpsest-archive",
  "schemaVersion": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "records": []
}
```

The timestamp above is illustrative. Importers must validate timestamps rather than trusting example values. Version 1 contains only the fields shown; unknown fields and unsupported schema versions are rejected. Record history and attachments are not part of this version.

## 2. Record

A record represents a dated item in the archive.

Proposed fields:

| Field | Type | Notes |
| --- | --- | --- |
| id | string | Stable unique identifier |
| type | string | Controlled record type |
| title | string | Short human-readable title |
| body | string | Plain text or a documented structured format |
| occurredAt | string | ISO 8601 instant; canonical persisted form is UTC |
| createdAt | string | Application-assigned creation instant; canonical persisted form is UTC |
| updatedAt | string | Application-assigned last-update instant; canonical persisted form is UTC |
| tags | string[] | Normalized labels |
| attachmentIds | string[] | References to separately stored attachments |

### Timestamp rules

Timestamp fields represent instants, not floating local wall-clock times.

- Accepted timestamp input must include `Z` or an explicit numeric UTC offset.
- Persisted timestamps use canonical UTC ISO 8601 with millisecond precision, such as `2026-12-30T04:18:00.000Z`.
- The interface displays instants in the viewer's current local time zone. The stored value does not change when the viewer travels or changes time zones.
- `occurredAt` is the time the event happened. `createdAt` and `updatedAt` are managed by the application during normal record operations.
- Import preserves the represented instants and normalizes their representation to UTC; it does not replace historical timestamps with the import time.
- Date-only concepts must use a separate date-only field and must not be guessed into a time zone.

See [ADR 0002: Timestamp storage and display](docs/decisions/0002-timestamp-storage-and-display.md).

Records should have explicit validation limits for text length, tag count, and attachment references.

## 3. Revision (future schema)

Record-history entries are not included in portable archive schema version 1. They require a separately versioned design before export or import support is added.

A revision captures a prior or current state of a record.

Proposed fields:

| Field | Type | Notes |
| --- | --- | --- |
| id | string | Unique revision identifier |
| recordId | string | Parent record identifier |
| revision | integer | Monotonically increasing per record |
| createdAt | string | Revision instant, canonical UTC |
| snapshot | object | Validated record snapshot |
| reason | string | Optional change description |

Revision retention and storage growth policies remain open design questions.

## 4. Attachments

Attachments should be represented by metadata and stable identifiers, not embedded as arbitrary executable content.

The initial implementation must define accepted media types, maximum sizes, integrity checks, and export behavior before attachment support is considered complete.

## 5. Validation rules

- IDs must be unique within their entity collection.
- Every revision must reference an existing record.
- Revision numbers must be valid and ordered per record.
- Timestamps must parse, include an explicit zone, and normalize to canonical UTC.
- Unknown fields must follow an explicit compatibility policy.
- Imported values must be treated as untrusted input.
- Size and count limits must be enforced before persistence.

## 6. Compatibility

Once schema version 1 is released, changes that alter interpretation or required fields must use an explicit migration. A migration must be deterministic, testable, and non-destructive to the source archive.
