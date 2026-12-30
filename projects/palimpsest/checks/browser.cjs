// Optional browser checks. Run from the project with Playwright available.
const { chromium } = require("playwright");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const assert = require("node:assert/strict");

async function run(checks, { quotaSize } = {}) {
  const root = path.resolve(__dirname, "..");
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  try {
    console.log("Browser", browser.version(), os.platform(), os.release(), new Date().toISOString());
    const context = await browser.newContext();
    const origin = "http://localhost:4173";
    const files = new Map(["storage/indexeddb-adapter", "application/archive-service", "domain/record", "domain/archive-store",
      "archive/portable-archive", "application/archive-import"]
      .map(name => [origin + "/src/" + name + ".js", fs.readFileSync(path.join(root, "src", name + ".js"), "utf8")]));
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url === origin + "/") return route.fulfill({ contentType: "text/html", body: "<title>Archive checks</title>" });
      if (files.has(url)) return route.fulfill({ contentType: "text/javascript", body: files.get(url) });
      return route.abort();
    });
    const errors = [];
    context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
    async function start(page) {
      await page.goto(origin);
      await page.evaluate(async () => {
        const { createIndexedDbAdapter } = await import("/src/storage/indexeddb-adapter.js");
        const { createArchiveService } = await import("/src/application/archive-service.js");
        const at = "2026-01-02T00:00:00Z";
        window.row = id => ({ id, type: "note", title: "T", body: "", tags: [], attachmentIds: [],
          occurredAt: at, createdAt: at, updatedAt: at });
        window.openStore = (databaseName, version = 1) => createIndexedDbAdapter({ databaseName, version });
        window.serviceFor = createArchiveService;
        window.db = await openStore("synthetic");
        window.service = serviceFor(db);
      });
    }
    const a = await context.newPage();
    const b = await context.newPage();
    // Use a fresh Chromium context before any IndexedDB write can cache a quota grant.
    if (quotaSize !== undefined) {
      const session = await context.newCDPSession(a);
      await session.send("Storage.overrideQuotaForOrigin", { origin, quotaSize });
      const info = await session.send("Storage.getUsageAndQuota", { origin });
      assert.equal(info.overrideActive, true);
      assert.equal(info.quota, quotaSize);
    }
    await start(a);
    await start(b);
    let timer;
    try {
      await Promise.race([
        checks({ a, b, start, errors }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("IndexedDB checks timed out.")), 30000);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
module.exports = run;
