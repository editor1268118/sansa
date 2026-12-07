import assert from "node:assert/strict";
import fs from "node:fs";
import { connect, navigate, delay } from "./cdp.mjs";
const c = await connect();
const external = [],
  errors = [];
c.on((m) => {
  if (
    m.method === "Network.requestWillBeSent" &&
    /formsubmit\.co/.test(m.params.request.url)
  )
    external.push(m.params.request.url);
  if (m.method === "Runtime.exceptionThrown")
    errors.push(m.params.exceptionDetails.text);
});
async function wait(expression) {
  for (let i = 0; i < 150; i++) {
    if (await c.evaluate(expression)) return;
    await delay(100);
  }
  throw new Error("Timed out: " + expression);
}
async function fill(values) {
  await c.evaluate(
    `(()=>{const f=document.querySelector('form');for(const [name,value] of Object.entries(${JSON.stringify(values)})){const el=f.elements.namedItem(name);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}f.querySelector('input[type=checkbox]').click();f.requestSubmit();})()`,
  );
  await wait('location.pathname==="/thank-you"');
  await wait(
    'document.querySelector("main h1")?.textContent.includes("Your request has been sent")',
  );
  assert.equal(await c.evaluate("location.origin"), "http://127.0.0.1:5174");
}
await navigate(c, "http://127.0.0.1:5174/contact");
await fill({
  name: "QA Contact",
  email: "",
  department: "Cardiology",
  message: "QA message saved on the hospital website.",
});
await navigate(c, "http://127.0.0.1:5174/Book-An-Appointment");
await fill({
  "First Name": "QA",
  "Last Name": "Appointment",
  Mobile: "1234567890",
  Email: "",
  Gender: "Others",
  Department: "Surgical Oncology",
  "Preferred Date": "2027-12-01",
  "Preferred Time": "Morning",
});
await navigate(c, "http://127.0.0.1:5174/admin");
await wait('!!document.querySelector("input[name=username]")');
await c.evaluate(
  `document.querySelector('[name=username]').value='admin';document.querySelector('[name=password]').value='qa-onsite-only';document.querySelector('form').requestSubmit()`,
);
await wait('document.body.innerText.includes("Leads captured")');
await c.evaluate(
  `Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Forms & leads').click()`,
);
await wait('document.body.textContent.includes("QA Contact")');
const report = await c.evaluate(
  `(async()=>{const r=await fetch('/admin-api/report');return r.json()})()`,
);
assert.equal(report.totals.received, 2);
assert.equal(
  report.leads.find((l) => l.type === "contact").details.message,
  "QA message saved on the hospital website.",
);
assert.equal(
  report.leads.find((l) => l.type === "appointment").details.preferredTime,
  "Morning",
);
assert.match(
  await c.evaluate("document.body.textContent"),
  /QA message saved on the hospital website/,
);
assert.match(await c.evaluate("document.body.textContent"), /Saved on website/);
assert.deepEqual(external, []);
assert.deepEqual(errors, []);
fs.writeFileSync(
  "docs/qa/onsite-forms-results.json",
  JSON.stringify(
    {
      environment:
        "Local real HTTP backend with temporary in-memory database; no production enquiries",
      results: [
        "Contact and appointment requests saved through actual website endpoint",
        "Both forms stay on the website and open its thank-you page",
        "Contact messages and appointment preferences visible in authenticated admin",
        "Received counts come from persisted leads",
        "No FormSubmit requests",
        "No browser runtime exceptions",
      ],
    },
    null,
    2,
  ),
);
c.close();
console.log("PASS actual onsite form-to-dashboard workflow");
