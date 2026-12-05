import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAdminServer, hashPassword } from "./admin-server.mjs";

test("one website origin serves public pages, admin, assets and protected API", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "sansa-website-"));
  mkdirSync(path.join(root, "assets"));
  mkdirSync(path.join(root, "Cardiology"));
  writeFileSync(path.join(root, "index.html"), "<h1>Website application</h1>");
  writeFileSync(
    path.join(root, "Cardiology", "index.html"),
    "<h1>Cardiology</h1>",
  );
  writeFileSync(path.join(root, "assets", "app.js"), "console.log('website')");
  writeFileSync(path.join(root, ".env"), "must never be served");
  const origin = "http://localhost:3000";
  const server = createAdminServer({
    webRoot: root,
    database: ":memory:",
    passwordHash: hashPassword("test-password"),
    username: "admin",
    origins: [origin],
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(base + "/");
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-robots-tag"), null);
    assert.match(await home.text(), /Website application/);
    const admin = await fetch(base + "/admin");
    assert.equal(admin.status, 200);
    assert.equal(admin.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(admin.headers.get("cache-control"), "no-store");
    assert.match(await admin.text(), /Website application/);
    assert.match(
      await (await fetch(base + "/Cardiology")).text(),
      /Cardiology/,
    );
    const asset = await fetch(base + "/assets/app.js");
    assert.match(asset.headers.get("content-type"), /javascript/);
    assert.match(asset.headers.get("cache-control"), /immutable/);
    assert.equal((await fetch(base + "/assets/missing.js")).status, 404);
    assert.equal((await fetch(base + "/.env")).status, 404);
    assert.equal((await fetch(base + "/%2e%2e%2fprivate.txt")).status, 404);
    const head = await fetch(base + "/admin", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal((await fetch(base + "/admin-api/report")).status, 401);
    const login = await fetch(base + "/admin-api/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "test-password" }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const report = await fetch(base + "/admin-api/report", {
      headers: { Origin: origin, Cookie: cookie },
    });
    assert.equal(report.status, 200);
    assert.equal((await report.json()).totals.pageviews, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  }
});
