import mysql from "mysql2/promise";
import { buildReport, reportSince } from "./report.mjs";

export async function createMysqlStore(options) {
  for (const key of ["host", "user", "password", "database"]) {
    if (!options[key])
      throw new Error(
        `MySQL ${key} is missing. Set DB_HOST, DB_USER, DB_PASSWORD and DB_NAME in the hosting environment.`,
      );
  }
  const pool = mysql.createPool({
    ...options,
    charset: "utf8mb4",
    connectionLimit: 5,
    waitForConnections: true,
    queueLimit: 100,
    connectTimeout: 10000,
    enableKeepAlive: true,
    multipleStatements: false,
  });
  let closing;
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS sansa_events (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      at CHAR(24) CHARACTER SET ascii NOT NULL,
      kind VARCHAR(32) NOT NULL,
      visitor VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      session VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      path VARCHAR(180) NOT NULL, source VARCHAR(80) NOT NULL,
      device VARCHAR(16) NOT NULL, form VARCHAR(24) NOT NULL,
      INDEX sansa_events_at (at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await pool.query(`CREATE TABLE IF NOT EXISTS sansa_leads (
      id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
      at CHAR(24) CHARACTER SET ascii NOT NULL,
      updated CHAR(24) CHARACTER SET ascii NOT NULL,
      type VARCHAR(24) NOT NULL, name VARCHAR(160) NOT NULL,
      mobile VARCHAR(30) NOT NULL, email VARCHAR(254) NOT NULL,
      department VARCHAR(80) NOT NULL, path VARCHAR(180) NOT NULL,
      outcome VARCHAR(24) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'New',
      INDEX sansa_leads_at (at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const [columns] = await pool.query(
      "SHOW COLUMNS FROM sansa_leads LIKE 'details'",
    );
    if (!columns.length)
      await pool.query("ALTER TABLE sansa_leads ADD COLUMN details TEXT NULL");
  } catch (e) {
    await pool.end();
    throw e;
  }
  return {
    async event(data) {
      await pool.execute(
        "INSERT INTO sansa_events(at,kind,visitor,session,path,source,device,form) VALUES(?,?,?,?,?,?,?,?)",
        [
          new Date().toISOString(),
          data.kind,
          data.visitor,
          data.session,
          data.path,
          data.source,
          data.device,
          data.form,
        ],
      );
    },
    async lead(data) {
      const now = new Date().toISOString();
      await pool.execute(
        `INSERT INTO sansa_leads(id,at,updated,type,name,mobile,email,department,path,outcome,details) VALUES(?,?,?,?,?,?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE updated=VALUES(updated), outcome=IF(outcome IN ('acknowledged','received'),outcome,VALUES(outcome))`,
        [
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
        ],
      );
    },
    async report(days) {
      const since = reportSince(days);
      const [[events], [leads], [counts], [received]] = await Promise.all([
        pool.execute("SELECT * FROM sansa_events WHERE at>=? ORDER BY at,id", [
          since,
        ]),
        pool.execute(
          "SELECT * FROM sansa_leads WHERE at>=? ORDER BY at DESC LIMIT 1000",
          [since],
        ),
        pool.execute("SELECT COUNT(*) AS count FROM sansa_leads WHERE at>=?", [
          since,
        ]),
        pool.execute(
          "SELECT type,COUNT(*) AS count FROM sansa_leads WHERE at>=? AND outcome='received' GROUP BY type",
          [since],
        ),
      ]);
      return buildReport({
        events,
        leads,
        totalLeads: Number(counts[0].count),
        received,
        days,
        since,
      });
    },
    async status(id, status) {
      const [result] = await pool.execute(
        "UPDATE sansa_leads SET status=?,updated=? WHERE id=?",
        [status, new Date().toISOString(), id],
      );
      return result.affectedRows;
    },
    async prune() {
      const cutoff = new Date(Date.now() - 180 * 86400000).toISOString();
      await pool.execute("DELETE FROM sansa_events WHERE at<?", [cutoff]);
      await pool.execute("DELETE FROM sansa_leads WHERE at<?", [cutoff]);
    },
    close() {
      closing ||= pool.end();
      return closing;
    },
  };
}
