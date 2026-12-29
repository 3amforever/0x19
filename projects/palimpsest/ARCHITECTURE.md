# Architecture

## 1. Architectural direction

Palimpsest is planned as a local-first application with a domain core that does not depend on browser UI components or a specific persistence engine.

The initial release should be a single-user application that can operate without a network connection after its assets are available locally.

## 2. Logical components

| Component | Responsibility |
| --- | --- |
| Domain core | Record types, validation rules, identifiers, and domain operations |
| Application services | Coordinate commands such as create, revise, restore, import, and export |
| Persistence adapter | Read and write validated application state |
| Archive module | Encode, decode, validate, and migrate portable archives |
| History module | Store revisions and expose comparison and restore operations |
| Timeline query | Sort, filter, and paginate records without owning persistence |
| UI | Present state and collect user actions; must not bypass application services |

## 3. Dependency direction

The UI calls application services. Application services depend on domain contracts and interfaces. Persistence and file-format implementations adapt those interfaces.

The domain core must not import browser UI code or directly access browser globals. This keeps the most important rules testable outside the browser.

## 4. Data flow

### Write

1. Receive a user command.
2. Validate the command and referenced entities.
3. Build the proposed next state or revision.
4. Persist the change through one controlled transaction.
5. Update the visible state only after persistence succeeds.
6. Report errors without pretending the write completed.

### Import

1. Read the selected archive as untrusted input.
2. Check format identifier and schema version.
3. Validate structure, field types, identifiers, and size limits.
4. Migrate supported older versions into the current in-memory model.
5. Present a clear summary of the proposed operation.
6. Require explicit confirmation before replacing or merging data.
7. Commit atomically where the storage adapter supports it.
8. Verify the resulting state before reporting success.

### Export

1. Read a consistent snapshot.
2. Serialize using a documented archive schema.
3. Include format and schema version metadata.
4. Produce a file without mutating the active dataset.

## 5. Persistence strategy

The first browser implementation is expected to use IndexedDB behind a storage adapter. This is a proposal, not a final commitment. The adapter must provide transaction boundaries and predictable error behavior.

The application must not silently fall back to a weaker storage mechanism after a persistence failure.

## 6. Failure handling

- A failed write must not be presented as saved.
- A malformed archive must not alter existing data.
- Unsupported future schema versions must be rejected safely.
- A failed migration must leave the original archive unchanged.
- Storage errors must be visible and actionable.
- Recovery operations must be explicit and tested.

## 7. Testing strategy

The project should include unit tests for domain rules, contract tests for storage adapters, archive compatibility tests, and browser-level tests for critical user flows.

Critical flows include create, revise, reload, export, import rejection, successful restore, and interrupted or failed persistence.

## 8. Open questions

- Which record and attachment model best balances flexibility and validation?
- Should history be append-only in the initial version?
- What merge semantics are safe and understandable?
- What storage quotas and attachment limits should be enforced?
- Which browsers will be included in the first supported test matrix?

These questions must be resolved through small prototypes and documented decisions.
