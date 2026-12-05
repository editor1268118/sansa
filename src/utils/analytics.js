import { adminApiBase } from "./adminApi";

const uuid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
let visitor, session, source;
function identity() {
  try {
    visitor ||= localStorage.getItem("sansa_visitor") || uuid();
    localStorage.setItem("sansa_visitor", visitor);
    const saved = JSON.parse(sessionStorage.getItem("sansa_visit") || "null");
    session = saved && Date.now() - saved.at < 1800000 ? saved.id : uuid();
    sessionStorage.setItem(
      "sansa_visit",
      JSON.stringify({ id: session, at: Date.now() }),
    );
    source ||= sessionStorage.getItem("sansa_source");
    if (!source) {
      const ref = document.referrer ? new URL(document.referrer) : null;
      source =
        ref && ref.hostname !== location.hostname ? ref.hostname : "Direct";
      sessionStorage.setItem("sansa_source", source);
    }
  } catch {
    visitor ||= uuid();
    session ||= uuid();
    source ||= "Direct";
  }
  return { visitor, session, source };
}
async function record(path, data) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      await fetch(`${adminApiBase}/admin-api/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        keepalive: true,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* Tracking failures must never block patient enquiries. */
  }
}
export function track(kind, form = "") {
  if (location.pathname.startsWith("/admin") || navigator.doNotTrack === "1")
    return Promise.resolve();
  return record("event", {
    ...identity(),
    kind,
    form,
    path: location.pathname,
    device: /iPad|Tablet/i.test(navigator.userAgent)
      ? "Tablet"
      : /Mobi|Android/i.test(navigator.userAgent)
        ? "Mobile"
        : "Desktop",
  });
}
export function captureLead(id, type, values, outcome) {
  return record("lead", {
    id,
    type,
    ...values,
    outcome,
    path: location.pathname,
  });
}
export function newLeadId() {
  return uuid();
}
