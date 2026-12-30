import test from "node:test";
import assert from "node:assert/strict";
import { createArchiveService } from "../../src/application/archive-service.js";
import { validateRecord } from "../../src/domain/record.js";

const at = "2024-02-29T23:59:59.100-05:00";
const record = { id: "r", type: "note", title: "note", body: "", tags: [], attachmentIds: [],
  occurredAt: at, createdAt: at, updatedAt: at };

test("check calendar days in the timestamp's written offset", () => {
  for (const date of ["1900-02-29", "2026-02-29", "2024-02-30", "2026-04-31", "2026-00-01"]) {
    for (const field of ["occurredAt", "createdAt", "updatedAt"]) {
      const result = validateRecord({ ...record, [field]: date + "T00:01:00+09:00" });
      assert.equal(result.ok, false, date);
      assert.equal(result.issues[0].path, field);
    }
  }
  for (const date of ["2000-02-29", "2024-02-29", "2026-03-01", "0096-02-29"]) {
    assert.ok(validateRecord({ ...record, occurredAt: date + "T00:01:00+09:00" }).ok);
  }
});

test("sparse arrays cannot introduce undefined IDs or tags", () => {
  for (const field of ["tags", "attachmentIds"]) {
    const result = validateRecord({ ...record, [field]: Array(1) });
    assert.equal(result.ok, false);
    assert.equal(result.issues[0].path, field + "[0]");
  }
});

test("invalid targets never reach the adapter", async () => {
  const never = () => assert.fail("unexpected storage call");
  const service = createArchiveService({ readSnapshot: never, commit: never });
  for (const id of [null, "", " ", " r ", 1, ["r"], {}]) {
    assert.equal((await service.remove(id, 0)).error.code, "INVALID_ID");
    assert.equal((await service.revise(id, {}, 0)).error.code, "INVALID_ID");
  }
  assert.equal((await service.revise("r", {})).error.code, "INVALID_REVISION");
});

test("revision uses submitted values, including both array fields", async () => {
  const service = createArchiveService({
    clock: () => new Date("2026-12-30T12:00:00.000Z"),
    readSnapshot: async () => ({ revision: 4, records: [record] }),
    commit: async (command, revision) => {
      assert.equal(revision, 4);
      assert.deepEqual(command.record, {
        ...record,
        title: "one",
        tags: ["a"],
        attachmentIds: ["x"],
        occurredAt: "2024-03-01T04:59:59.100Z",
        createdAt: "2024-03-01T04:59:59.100Z",
        updatedAt: "2026-12-30T12:00:00.000Z"
      });
      return { ok: true, revision: 5 };
    }
  });
  const patch = { title: "one", tags: ["a"], attachmentIds: ["x"] };
  const result = service.revise("r", patch, 4);
  patch.title = "two";
  patch.tags[0] = "b";
  patch.attachmentIds.push("y");
  assert.equal((await result).revision, 5);
});

test("read failure during an edit returns an error without writing", async () => {
  const service = createArchiveService({
    readSnapshot: async () => { throw new Error("unavailable"); },
    commit: () => assert.fail("unexpected write")
  });
  assert.equal((await service.revise("r", { title: "edit" }, 0)).error.code, "READ_FAILED");
});
