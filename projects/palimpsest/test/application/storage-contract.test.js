import test from "node:test";
import assert from "node:assert/strict";
import { createArchiveService } from "../../src/application/archive-service.js";
import { createArchiveStore } from "../../src/domain/archive-store.js";

const at = "2026-01-01T00:00:00.000Z";
const record = { id: "r", type: "note", title: "old", body: "", tags: [], attachmentIds: [],
  occurredAt: at, createdAt: at, updatedAt: at };
const never = () => assert.fail("unexpected storage call");

test("both edit paths reject empty or unknown fields without changing state", async () => {
  const memory = createArchiveStore([record]);
  const service = createArchiveService({ readSnapshot: never, commit: never });
  for (const changes of [{}, { titlle: "bad" }, { title: "new", tags2: [] }, new Date()]) {
    assert.equal((await service.revise("r", changes, 0)).error.code, "INVALID_COMMAND");
    assert.equal(memory.revise("r", changes, 0).error.code, "INVALID_COMMAND");
  }
  assert.deepEqual(memory.snapshot(), { revision: 0, records: [record] });
});

test("single-record read preserves the token for the final commit", async () => {
  const service = createArchiveService({
    readSnapshot: never,
    readRecord: async id => { assert.equal(id, "r"); return { revision: 7, record }; },
    commit: async (command, token) => {
      assert.equal(token, 7);
      assert.equal(command.type, "put");
      assert.deepEqual(command.record, { ...record, title: "new", updatedAt: "2026-01-02T00:00:00.000Z" });
      // A different tab committed after the read. The service must not retry.
      return { ok: false, error: { code: "STALE_STATE" } };
    }
  }, { clock: () => new Date("2026-01-02T00:00:00.000Z") });
  assert.equal((await service.revise("r", { title: "new" }, 7)).error.code, "STALE_STATE");
});

test("stale reads and missing rows do not submit a write", async () => {
  const service = createArchiveService({
    readSnapshot: never,
    readRecord: async () => ({ revision: 2, record: undefined }),
    commit: never
  });
  assert.equal((await service.revise("r", { body: "x" }, 1)).error.code, "STALE_STATE");
  assert.equal((await service.revise("r", { body: "x" }, 2)).error.code, "NOT_FOUND");
});

test("snapshot export works with older adapters and leaves their data untouched", async () => {
  const state = { revision: 1, records: [record] };
  const service = createArchiveService({ readSnapshot: async () => structuredClone(state), commit: never });
  const exported = await service.exportSnapshot();
  exported.records[0].title = "changed";
  assert.deepEqual(await service.snapshot(), state);
});

test("a failed export never falls back to another read", async () => {
  const service = createArchiveService({
    readSnapshot: never, commit: never,
    exportSnapshot: async () => { throw new Error("unavailable"); }
  });
  await assert.rejects(service.exportSnapshot(), /unavailable/);
});
