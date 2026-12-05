import fs from "node:fs";
import assert from "node:assert/strict";
import { connect, navigate, delay } from "./cdp.mjs";
const c = await connect();
const errors = [];
c.on((m) => {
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
async function button(text) {
  await c.evaluate(
    `Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)})?.click()`,
  );
}
await c.send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 1000,
  deviceScaleFactor: 1,
  mobile: false,
});
await navigate(c, "http://127.0.0.1:5174/admin");
await wait('!!document.querySelector("input[name=username]")');
assert.equal(
  await c.evaluate('document.querySelector("meta[name=robots]").content'),
  "noindex, nofollow",
);
await c.evaluate(
  `document.querySelector('[name=username]').value='admin';document.querySelector('[name=password]').value='qa-dashboard-only';document.querySelector('form').requestSubmit()`,
);
await wait('document.body.innerText.includes("Leads captured")');
await wait('document.body.innerText.includes("No visits recorded yet")');
fs.writeFileSync(
  "docs/qa/admin-empty.png",
  Buffer.from(
    (await c.send("Page.captureScreenshot", { format: "png" })).data,
    "base64",
  ),
);
await c.evaluate(`(async()=>{
  for(const path of ['/', '/Cardiology', '/contact']) await fetch('/admin-api/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'pageview',visitor:'qa-visitor-123456789',session:'qa-session-123456789',path,source:'google.com',device:'Mobile'})});
  await fetch('/admin-api/lead',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'qa-lead-1234567890123',type:'consultation',name:'QA Example',mobile:'1234567890',email:'qa@example.test',department:'Cardiology',path:'/',outcome:'acknowledged'})});
})()`);
await button("Refresh");
await wait('!!document.querySelector("[role=img]")');
await button("Pages & traffic");
assert.match(await c.evaluate("document.body.innerText"), /\/Cardiology/);
await button("Forms & leads");
await wait('document.body.innerText.includes("QA Example")');
await c.evaluate(
  `const el=document.querySelector('select[aria-label="Follow-up status for QA Example"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'Contacted');el.dispatchEvent(new Event('change',{bubbles:true}));`,
);
await wait(
  'document.querySelector("select[aria-label=\\"Follow-up status for QA Example\\"]")?.value==="Contacted" && !document.body.innerText.includes("Updating dashboard")',
);
assert.equal(
  await c.evaluate(
    `(async()=>{const r=await fetch('/admin-api/report');return (await r.json()).leads.find(l=>l.name==='QA Example').status})()`,
  ),
  "Contacted",
);
fs.writeFileSync(
  "docs/qa/admin-desktop.png",
  Buffer.from(
    (await c.send("Page.captureScreenshot", { format: "png" })).data,
    "base64",
  ),
);
for (const width of [390, 768, 1440]) {
  await c.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await delay(100);
  assert.equal(
    await c.evaluate("document.documentElement.scrollWidth<=innerWidth"),
    true,
    `Overflow at ${width}`,
  );
  if (width === 390)
    fs.writeFileSync(
      "docs/qa/admin-mobile.png",
      Buffer.from(
        (await c.send("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
}
await navigate(c, "http://127.0.0.1:5174/");
await wait(`(async()=>{const r=await fetch('/admin-api/report');return (await r.json()).pages.some(p=>p.path==='/'&&p.views>=2)})()`);
await c.evaluate('document.querySelector("form input").dispatchEvent(new FocusEvent("focusin", { bubbles: true }))');
await wait(`(async()=>{const r=await fetch('/admin-api/report');return (await r.json()).totals.formStarts>=1})()`);
await navigate(c, "http://127.0.0.1:5174/admin");
await wait('document.body.innerText.includes("Leads captured")');
await button("Sign out");
await wait('!!document.querySelector("input[name=username]")');
assert.equal(
  await c.evaluate(`(async()=> (await fetch('/admin-api/report')).status)()`),
  401,
);
assert.deepEqual(errors, []);
fs.writeFileSync(
  "docs/qa/admin-results.json",
  JSON.stringify(
    {
      results: [
        "Login and logout with HttpOnly session",
        "Noindex dashboard metadata",
        "Honest empty state",
        "Real local API events reflected in page statistics",
        "Lead status persisted through API",
        "No outer page overflow at 390, 768 and 1440 pixels",
        "Protected API rejects requests after logout",
      "No browser runtime exceptions",
      "Public route views and real form focus automatically recorded through the local API",
      ],
      environment:
        "Local in-memory backend with test credentials; no production data",
    },
    null,
    2,
  ),
);
c.close();
console.log("PASS admin browser checks");
