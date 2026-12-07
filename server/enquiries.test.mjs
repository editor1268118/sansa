import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminServer, hashPassword } from "./admin-server.mjs";
import { createStore } from "./store.mjs";

test("website enquiries save complete details, deduplicate retries and reject invalid forms", async () => {
  const store = createStore(":memory:");
  const origin = "http://localhost:3000";
  const server = createAdminServer({
    store,
    passwordHash: hashPassword("test-only"),
    username: "admin",
    origins: [origin],
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/admin-api/enquiry`;
  const send = (body) =>
    fetch(endpoint, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  try {
    const contact = {
      id: "contact-1234567890",
      type: "contact",
      name: "Test Person",
      email: "",
      department: "Cardiology",
      message: "Please contact me about availability.",
      consent: true,
      path: "/contact",
    };
    assert.equal((await send({ ...contact, consent: false })).status, 400);
    assert.equal((await send({ ...contact, website: "spam" })).status, 400);
    assert.equal((await send({ ...contact, email: "invalid" })).status, 400);
    assert.equal(
      (await send({ ...contact, message: "a".repeat(2001) })).status,
      400,
    );
    assert.equal(store.report(7).totals.leads, 0);
    const response = await send({ ...contact, email: undefined });
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { received: true, id: contact.id });
    assert.equal((await send(contact)).status, 202);
    let report = store.report(7);
    assert.equal(report.totals.leads, 1);
    assert.equal(report.totals.received, 1);
    assert.equal(report.forms.find((f) => f.name === "contact").received, 1);
    assert.equal(report.leads[0].details.message, contact.message);
    assert.equal(report.leads[0].email, "");
    assert.equal(report.leads[0].outcome, "received");
    const preferredDate = new Date(Date.now() + 86400000)
      .toISOString()
      .slice(0, 10);
    const appointment = {
      ...contact,
      id: "appointment-1234567890",
      type: "appointment",
      mobile: "1234567890",
      gender: "Others",
      preferredDate,
      preferredTime: "Morning",
      path: "/Book-An-Appointment",
    };
    assert.equal((await send({ ...appointment, mobile: "123" })).status, 400);
    assert.equal(
      (await send({ ...appointment, preferredDate: "2020-01-01" })).status,
      400,
    );
    assert.equal(
      (await send({ ...appointment, preferredTime: "Invalid" })).status,
      400,
    );
    assert.equal((await send(appointment)).status, 202);
    report = store.report(7);
    const saved = report.leads.find((l) => l.id === appointment.id);
    assert.equal(saved.details.preferredDate, preferredDate);
    assert.equal(saved.details.preferredTime, "Morning");
    assert.equal(saved.details.gender, "Others");
    assert.equal(report.totals.received, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("website does not confirm an enquiry when persistence fails", async () => {
  const server = createAdminServer({
    store: {
      prune() {},
      close() {},
      async lead() {
        throw new Error("Simulated database failure");
      },
    },
    passwordHash: hashPassword("test-only"),
    username: "admin",
    origins: ["http://localhost:3000"],
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/admin-api/enquiry`,
      {
        method: "POST",
        headers: {
          Origin: "http://localhost:3000",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: "contact-1234567890",
          type: "contact",
          name: "Test",
          email: "",
          department: "Cardiology",
          message: "",
          consent: true,
        }),
      },
    );
    assert.equal(response.status, 503);
    assert.notEqual((await response.json()).received, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
