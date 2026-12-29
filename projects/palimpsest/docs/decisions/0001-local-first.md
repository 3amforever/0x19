# ADR 0001: Local-first initial release

- Status: Accepted for initial design
- Date: 2026-12-29

## Context

An archive application may contain highly personal or irreplaceable records. Requiring a hosted account or remote service would introduce additional operational, privacy, and availability dependencies.

## Decision

The initial release will be designed as a local-first, single-user application. Core operations must work without a remote backend. Data portability will be provided through a documented archive format.

## Consequences

### Positive

- Users retain direct control over their archive files and local data.
- The initial system has a smaller operational footprint.
- Core behavior can be tested without a network service.
- Export and import become explicit product capabilities.

### Trade-offs

- Browser storage can be cleared, restricted, or evicted.
- Data does not automatically synchronize across devices.
- Users are responsible for maintaining independent backups.
- Cross-device collaboration is outside the initial scope.

## Revisit when

This decision may be revisited if a future proposal introduces optional synchronization. Such a proposal must define encryption, identity, conflict resolution, data retention, and user-controlled deletion before implementation.
