import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAdminServer, hashPassword } from "./admin-server.mjs";

test("protected persistent dashboard API, ingestion, aggregation and follow-up", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "sansa-admin-test-"));
  const config = {
    database: path.join(directory, "test.sqlite"),
    passwordHash: hashPassword("test-only-password"),
    username: "admin",
    origins: ["http://localhost:5173"],
    secure: false,
  };
  let server;
  let base;
  async function start() {
    server = createAdminServer(config);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  const request = (
    route,
    body,
    cookie = "",
    origin = "http://localhost:5173",
    method,
  ) =>
    fetch(base + "/admin-api" + route, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    await start();
    assert.equal((await request("/report")).status, 401);
    assert.equal(
      (await request("/login", { username: "admin", password: "wrong" }))
        .status,
      401,
    );
    assert.equal(
      (
        await request(
          "/login",
          { username: "admin", password: "test-only-password" },
          "",
          "https://evil.example",
        )
      ).status,
      403,
    );
    const login = await request("/login", {
      username: "admin",
      password: "test-only-password",
    });
    assert.equal(login.status, 200);
    assert.match(
      login.headers.get("set-cookie"),
      /HttpOnly; SameSite=Lax; Path=\/admin-api/,
    );
    const cookie = login.headers.get("set-cookie").split(";")[0];
    assert.equal((await request("/session", null, cookie)).status, 200);
    assert.equal((await request("/report?days=999", null, cookie)).status, 400);
    const event = {
      kind: "pageview",
      visitor: "visitor-1234567890",
      session: "session-1234567890",
      path: "/Cardiology",
      source: "google.com",
      device: "Mobile",
    };
    for (let i = 0; i < 2; i++)
      assert.equal((await request("/event", event)).status, 202);
    await request("/event", {
      ...event,
      session: "session-9876543210",
      path: "/contact",
    });
    await request("/event", { ...event, kind: "form_submit", form: "contact" });
    await request("/event", {
      ...event,
      kind: "form_acknowledged",
      form: "consultation",
    });
    assert.equal(
      (await request("/event", { ...event, visitor: "bad" })).status,
      400,
    );
    const lead = {
      id: "lead-1234567890123",
      type: "consultation",
      name: "Test Person",
      email: "test@example.test",
      mobile: "1234567890",
      department: "Cardiology",
      path: "/",
      outcome: "attempted",
      message: "Not stored",
    };
    assert.equal((await request("/lead", lead)).status, 202);
    await request("/lead", { ...lead, outcome: "acknowledged" });
    await request("/lead", lead);
    let report = await (await request("/report?days=7", null, cookie)).json();
    assert.equal(report.totals.pageviews, 3);
    assert.equal(report.totals.visitors, 1);
    assert.equal(report.totals.sessions, 2);
    assert.equal(report.totals.leads, 1);
    assert.equal(report.totals.attempts, 1);
    assert.equal(report.totals.acknowledged, 1);
    assert.equal(report.pages[0].path, "/Cardiology");
    assert.equal(report.pages[0].views, 2);
    assert.equal(report.leads[0].outcome, "acknowledged");
    assert.equal(report.leads[0].message, undefined);
    assert.equal(report.daily.length, 7);
    assert.equal(
      (
        await request(
          `/leads/${lead.id}`,
          { status: "Booked" },
          "",
          undefined,
          "PATCH",
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await request(
          `/leads/${lead.id}`,
          { status: "Invalid" },
          cookie,
          undefined,
          "PATCH",
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          `/leads/${lead.id}`,
          { status: "Booked" },
          cookie,
          undefined,
          "PATCH",
        )
      ).status,
      200,
    );
    assert.equal((await request("/logout", {}, cookie)).status, 200);
    assert.equal((await request("/session", null, cookie)).status, 401);
    await new Promise((resolve) => server.close(resolve));
    await start();
    assert.equal((await request("/session", null, cookie)).status, 401);
    const login2 = await request("/login", {
      username: "admin",
      password: "test-only-password",
    });
    report = await (
      await request(
        "/report",
        null,
        login2.headers.get("set-cookie").split(";")[0],
      )
    ).json();
    assert.equal(report.totals.pageviews, 3);
    assert.equal(report.leads[0].status, "Booked");
  } finally {
    if (server?.listening)
      await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  }
});
test("fails closed without credentials and limits login guesses", async () => {
  assert.throws(() => createAdminServer({}), /ADMIN_PASSWORD_HASH/);
  const server = createAdminServer({
    database: ":memory:",
    passwordHash: hashPassword("test-only"),
    username: "admin",
    origins: ["https://www.sansahospital.com"],
    secure: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/admin-api/login`;
    for (let i = 0; i < 8; i++) {
      const r = await fetch(url, {
        method: "POST",
        headers: {
          Origin: "https://www.sansahospital.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username: "admin", password: "incorrect" }),
      });
      assert.equal(r.status, 401);
    }
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: {
            Origin: "https://www.sansahospital.com",
            "Content-Type": "application/json",
          },
          body: "{}",
        })
      ).status,
      429,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
