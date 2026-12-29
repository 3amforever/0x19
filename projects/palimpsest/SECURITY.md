# Security and Privacy Considerations

## Current status

Palimpsest is in the design phase. This document records intended safeguards and does not claim that an implementation has been audited or certified.

## Data ownership

The initial design is local-first. No account or remote synchronization service is planned for the first release.

Local-first does not mean risk-free. Device compromise, browser profile loss, malicious extensions, disk failure, and accidental deletion can still expose or destroy data.

## Untrusted input

Imported archives and attachments must be treated as untrusted input.

The implementation should:

- Validate format, schema version, types, identifiers, and size limits.
- Reject unsupported formats and versions without mutating existing data.
- Avoid interpreting imported text as executable markup.
- Avoid rendering untrusted HTML.
- Restrict attachment types and document download behavior.
- Keep import and restore operations explicit.

## Storage and recovery

- Report persistence failures clearly.
- Never report a write as successful before the storage layer confirms it.
- Validate data before committing an import.
- Encourage regular exports to a separate, user-controlled location.
- Document the limits of browser-managed storage and backup procedures.

## Sensitive information

Users should be warned before sharing archives. Exports may contain private records and attachments. The application should not upload data without a clear, explicit user action and an understandable description of the destination.

## Security review

Before a stable release, review dependency exposure, content rendering, archive parsing, storage boundaries, backup and restore behavior, and the supported browser environment. Record findings and unresolved risks.
