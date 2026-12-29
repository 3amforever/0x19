# Data Model

This document describes a proposed initial model. Field names and constraints may change before the first stable schema is published.

## 1. Archive envelope

Every exported archive should identify its format and schema version.

```json
{
  "format": "palimpsest-archive",
  "schemaVersion": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "records": [],
  "revisions": []
}
```

The timestamp above is illustrative. Importers must validate timestamps rather than trusting example values.

## 2. Record

A record represents a dated item in the archive.

Proposed fields:

| Field | Type | Notes |
| --- | --- | --- |
| id | string | Stable unique identifier |
| type | string | Controlled record type |
| title | string | Short human-readable title |
| body | string | Plain text or a documented structured format |
| occurredAt | string | ISO 8601 date-time |
| createdAt | string | Creation timestamp |
| updatedAt | string | Most recent update timestamp |
| tags | string[] | Normalized labels |
| attachmentIds | string[] | References to separately stored attachments |

Records should have explicit validation limits for text length, tag count, and attachment references.

## 3. Revision

A revision captures a prior or current state of a record.

Proposed fields:

| Field | Type | Notes |
| --- | --- | --- |
| id | string | Unique revision identifier |
| recordId | string | Parent record identifier |
| revision | integer | Monotonically increasing per record |
| createdAt | string | Revision timestamp |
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
- Timestamps must parse and conform to the documented format.
- Unknown fields must follow an explicit compatibility policy.
- Imported values must be treated as untrusted input.
- Size and count limits must be enforced before persistence.

## 6. Compatibility

Once schema version 1 is released, changes that alter interpretation or required fields must use an explicit migration. A migration must be deterministic, testable, and non-destructive to the source archive.
