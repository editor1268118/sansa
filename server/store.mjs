import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function createStore(filename) {
  if (filename !== ":memory:")
    mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL,
      visitor TEXT NOT NULL, session TEXT NOT NULL, path TEXT NOT NULL,
      source TEXT NOT NULL, device TEXT NOT NULL, form TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_at ON events(at);
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY, at TEXT NOT NULL, updated TEXT NOT NULL,
      type TEXT NOT NULL, name TEXT NOT NULL, mobile TEXT NOT NULL,
      email TEXT NOT NULL, department TEXT NOT NULL, path TEXT NOT NULL,
      outcome TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New');
    CREATE INDEX IF NOT EXISTS leads_at ON leads(at);`);
  const event = db.prepare(
    "INSERT INTO events(at,kind,visitor,session,path,source,device,form) VALUES(?,?,?,?,?,?,?,?)",
  );
  const lead =
    db.prepare(`INSERT INTO leads(id,at,updated,type,name,mobile,email,department,path,outcome)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    updated=excluded.updated, outcome=CASE WHEN leads.outcome='acknowledged' THEN leads.outcome ELSE excluded.outcome END`);
  return {
    db,
    event(data) {
      event.run(
        new Date().toISOString(),
        data.kind,
        data.visitor,
        data.session,
        data.path,
        data.source,
        data.device,
        data.form,
      );
    },
    lead(data) {
      const now = new Date().toISOString();
      lead.run(
        data.id,
        now,
        now,
        data.type,
        data.name,
        data.mobile,
        data.email,
        data.department,
        data.path,
        data.outcome,
      );
    },
    report(days) {
      const since =
        new Date(Date.now() - (days - 1) * 86400000)
          .toISOString()
          .slice(0, 10) + "T00:00:00.000Z";
      const events = db
        .prepare("SELECT * FROM events WHERE at>=? ORDER BY at")
        .all(since);
      const leads = db
        .prepare("SELECT * FROM leads WHERE at>=? ORDER BY at DESC LIMIT 1000")
        .all(since);
      const totalLeads = db
        .prepare("SELECT COUNT(*) AS count FROM leads WHERE at>=?")
        .get(since).count;
      const views = events.filter((e) => e.kind === "pageview");
      const count = (items, key) =>
        Object.entries(
          items.reduce((a, e) => {
            a[e[key]] = (a[e[key]] || 0) + 1;
            return a;
          }, Object.create(null)),
        )
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);
      const pageMap = new Map();
      for (const e of views) {
        const page = pageMap.get(e.path) || {
          path: e.path,
          views: 0,
          visitors: new Set(),
          sessions: new Set(),
        };
        page.views++;
        page.visitors.add(e.visitor);
        page.sessions.add(e.session);
        pageMap.set(e.path, page);
      }
      const daily = [];
      for (let i = days - 1; i >= 0; i--) {
        const date = new Date(Date.now() - i * 86400000)
          .toISOString()
          .slice(0, 10);
        const dayViews = views.filter((e) => e.at.startsWith(date));
        daily.push({
          date,
          views: dayViews.length,
          visitors: new Set(dayViews.map((e) => e.visitor)).size,
        });
      }
      return {
        generatedAt: new Date().toISOString(),
        since,
        days,
        totals: {
          pageviews: views.length,
          visitors: new Set(views.map((e) => e.visitor)).size,
          sessions: new Set(views.map((e) => e.session)).size,
          leads: totalLeads,
          formStarts: events.filter((e) => e.kind === "form_start").length,
          attempts: events.filter((e) => e.kind === "form_submit").length,
          acknowledged: events.filter((e) => e.kind === "form_acknowledged")
            .length,
          failures: events.filter((e) => e.kind === "form_error").length,
          calls: events.filter((e) => e.kind === "phone_click").length,
        },
        daily,
        pages: [...pageMap.values()]
          .map((p) => ({
            ...p,
            visitors: p.visitors.size,
            sessions: p.sessions.size,
          }))
          .sort((a, b) => b.views - a.views),
        sources: count(views, "source"),
        devices: count(views, "device"),
        forms: ["consultation", "appointment", "contact", "laser"].map(
          (name) => ({
            name,
            starts: events.filter(
              (e) => e.form === name && e.kind === "form_start",
            ).length,
            attempts: events.filter(
              (e) => e.form === name && e.kind === "form_submit",
            ).length,
            acknowledged: events.filter(
              (e) => e.form === name && e.kind === "form_acknowledged",
            ).length,
            errors: events.filter(
              (e) => e.form === name && e.kind === "form_error",
            ).length,
          }),
        ),
        leads,
      };
    },
    status(id, status) {
      return db
        .prepare("UPDATE leads SET status=?,updated=? WHERE id=?")
        .run(status, new Date().toISOString(), id).changes;
    },
    prune() {
      const cutoff = new Date(Date.now() - 180 * 86400000).toISOString();
      db.prepare("DELETE FROM events WHERE at<?").run(cutoff);
      db.prepare("DELETE FROM leads WHERE at<?").run(cutoff);
    },
    close() {
      db.close();
    },
  };
}
