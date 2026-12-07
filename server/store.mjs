import { buildReport, reportSince } from "./report.mjs";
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
  if (
    !db
      .prepare("PRAGMA table_info(leads)")
      .all()
      .some((column) => column.name === "details")
  )
    db.exec("ALTER TABLE leads ADD COLUMN details TEXT");
  const event = db.prepare(
    "INSERT INTO events(at,kind,visitor,session,path,source,device,form) VALUES(?,?,?,?,?,?,?,?)",
  );
  const lead =
    db.prepare(`INSERT INTO leads(id,at,updated,type,name,mobile,email,department,path,outcome,details)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    updated=excluded.updated, outcome=CASE WHEN leads.outcome IN ('acknowledged','received') THEN leads.outcome ELSE excluded.outcome END`);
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
        JSON.stringify(data.details || {}),
      );
    },
    report(days) {
      const since = reportSince(days);
      const events = db
        .prepare("SELECT * FROM events WHERE at>=? ORDER BY at")
        .all(since);
      const leads = db
        .prepare("SELECT * FROM leads WHERE at>=? ORDER BY at DESC LIMIT 1000")
        .all(since);
      const totalLeads = db
        .prepare("SELECT COUNT(*) AS count FROM leads WHERE at>=?")
        .get(since).count;
      const received = db
        .prepare(
          "SELECT type,COUNT(*) AS count FROM leads WHERE at>=? AND outcome='received' GROUP BY type",
        )
        .all(since);
      return buildReport({ events, leads, totalLeads, received, days, since });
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
