import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { createMysqlStore } from "./mysql-store.mjs";
import { createAdminServer, hashPassword } from "./admin-server.mjs";

test("MySQL rejects incomplete configuration without silently using a file database", async () => {
  await assert.rejects(
    createMysqlStore({ host: "127.0.0.1" }),
    /MySQL user is missing/,
  );
});

test(
  "real MySQL tables, persistence, aggregation, retention and authenticated HTTP API",
  { skip: !process.env.MYSQL_TEST_PORT },
  async () => {
    // Only opt into an isolated local QA instance. Never use production DB_* values.
    const options = {
      host: "127.0.0.1",
      port: Number(process.env.MYSQL_TEST_PORT),
      user: "root",
      password: process.env.MYSQL_TEST_PASSWORD || "",
      database: "sansa_qa_" + randomBytes(6).toString("hex"),
      ...(process.env.MYSQL_TEST_PUBLIC_KEY
        ? { serverPublicKey: readFileSync(process.env.MYSQL_TEST_PUBLIC_KEY) }
        : {}),
    };
    const connection = await mysql.createConnection({
      ...options,
      database: undefined,
    });
    // Database identifier is generated above, not taken from external input.
    await connection.query(
      `CREATE DATABASE \`${options.database}\` CHARACTER SET utf8mb4`,
    );
    let store, server;
    try {
      // The QA server starts with an empty root password; create an isolated test
      // user so the real adapter still validates a nonempty password.
      const qaUser = "qa_" + randomBytes(6).toString("hex");
      const qaPassword = randomBytes(24).toString("hex");
      await connection.query("CREATE USER ?@'127.0.0.1' IDENTIFIED BY ?", [
        qaUser,
        qaPassword,
      ]);
      await connection.query(
        `GRANT ALL ON \`${options.database}\`.* TO ?@'127.0.0.1'`,
        [qaUser],
      );
      options.user = qaUser;
      options.password = qaPassword;
      try {
        store = await createMysqlStore(options);
        const event = {
          kind: "pageview",
          visitor: "visitor-1234567890",
          session: "session-1234567890",
          path: "/Cardiology",
          source: "google.com",
          device: "Mobile",
          form: "",
        };
        await store.event(event);
        await store.event(event);
        await store.event({
          ...event,
          kind: "form_submit",
          form: "consultation",
        });
        const lead = {
          id: "lead-1234567890123",
          type: "consultation",
          name: "O'Neil తెలుగు",
          mobile: "1234567890",
          email: "",
          department: "Cardiology",
          path: "/",
          outcome: "attempted",
        };
        await store.lead(lead);
        await store.lead({ ...lead, outcome: "acknowledged" });
        await store.lead(lead);
        let report = await store.report(7);
        assert.equal(report.totals.pageviews, 2);
        assert.equal(report.totals.visitors, 1);
        assert.equal(report.totals.leads, 1);
        assert.equal(report.totals.attempts, 1);
        assert.equal(report.leads[0].outcome, "acknowledged");
        assert.equal(report.leads[0].name, lead.name);
        assert.equal(report.leads[0].email, "");
        const enquiry = {
          ...lead,
          id: "contact-1234567890",
          type: "contact",
          outcome: "received",
          details: { message: "Please call about availability." },
        };
        await store.lead(enquiry);
        await store.lead(enquiry);
        const receivedReport = await store.report(7);
        assert.equal(receivedReport.totals.received, 1);
        assert.equal(
          receivedReport.forms.find((f) => f.name === "contact").received,
          1,
        );
        assert.equal(
          receivedReport.leads.find((l) => l.id === enquiry.id).details.message,
          enquiry.details.message,
        );
        await store.status(lead.id, "Booked");
        await store.close();
        store = await createMysqlStore(options);
        assert.equal(
          (await store.report(7)).leads.find((l) => l.id === lead.id).status,
          "Booked",
        );
        await connection.execute(
          `UPDATE \`${options.database}\`.sansa_events SET at=? WHERE id=1`,
          ["2020-01-01T00:00:00.000Z"],
        );
        await store.prune();
        assert.equal((await store.report(180)).totals.pageviews, 1);
        const origin = "http://localhost:3000";
        server = createAdminServer({
          databaseDriver: "mysql",
          store,
          passwordHash: hashPassword("test-only"),
          username: "admin",
          origins: [origin],
          secure: false,
        });
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const base = `http://127.0.0.1:${server.address().port}/admin-api`;
        assert.equal((await fetch(base + "/report")).status, 401);
        const login = await fetch(base + "/login", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({ username: "admin", password: "test-only" }),
        });
        const cookie = login.headers.get("set-cookie").split(";")[0];
        const response = await fetch(base + "/report?days=7", {
          headers: { Cookie: cookie },
        });
        assert.equal(response.status, 200);
        report = await response.json();
        assert.equal(
          report.leads.find((l) => l.id === lead.id).status,
          "Booked",
        );
        const httpEvent = await fetch(base + "/event", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(event),
        });
        assert.equal(httpEvent.status, 202);
        assert.equal((await store.report(7)).totals.pageviews, 2);
        await connection.query(
          `DROP TABLE \`${options.database}\`.sansa_events`,
        );
        const failedEvent = await fetch(base + "/event", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(event),
        });
        assert.equal(
          failedEvent.status,
          503,
          "Do not acknowledge an event that MySQL could not save",
        );
      } finally {
        if (server?.listening)
          await new Promise((resolve) => server.close(resolve));
        // Pool.end is idempotent; also await it after the server close event.
        if (store) await store.close();
        await connection.query("DROP USER IF EXISTS ?@'127.0.0.1'", [qaUser]);
      }
    } finally {
      await connection.query(`DROP DATABASE IF EXISTS \`${options.database}\``);
      await connection.end();
    }
  },
);
