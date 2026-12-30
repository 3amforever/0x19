# ADR 0002: Timestamp storage and display

- Status: Accepted for the prototype
- Date: 2026-12-30

## Context

Records may be created in one time zone and viewed in another. Storing an unqualified local date-time would make the represented moment ambiguous and could change its meaning during export, import, or travel.

## Decision

- Timestamp fields represent instants and must include an explicit UTC designator (`Z`) or numeric offset when accepted as input.
- The canonical persisted representation is UTC in ISO 8601 form, normalized to millisecond precision (for example, `2026-12-30T04:18:00.000Z`).
- The UI displays timestamps in the viewer's current local time zone. It may show the zone or offset where needed to avoid ambiguity.
- `occurredAt` represents when the event happened, not when the record was entered.
- `createdAt` is assigned by the application when a record is first created. `updatedAt` is assigned by the application whenever the record is changed.
- Import preserves valid source instants for all three fields; it must not replace historical timestamps with the import time. Imported timestamps are normalized to canonical UTC.
- Date-only values, if needed by a future feature, must be modeled separately rather than silently interpreted as midnight in an unknown time zone.

## Consequences

### Positive

- The same instant sorts consistently across devices and time zones.
- Travel and cross-device viewing do not change the underlying event moment.
- Exported archives have one unambiguous timestamp representation.
- Historical creation and update times can survive migration and import.

### Trade-offs

- The UI must format UTC instants for the viewer's local time zone.
- A local wall-clock time without an offset is insufficient to create a timestamp and must be paired with an explicit time zone before conversion.
- Tests must cover offset normalization and display behavior across time zones.

## Implementation notes

This decision defines the contract. Application-level timestamp generation, archive import behavior, and local-time display must be implemented and tested before being described as complete.
