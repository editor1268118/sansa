import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  FiActivity,
  FiUsers,
  FiFileText,
  FiPhone,
  FiLogOut,
  FiRefreshCw,
  FiDownload,
  FiSearch,
  FiArrowUpRight,
} from "react-icons/fi";
import { adminRequest } from "../../utils/adminApi";
import s from "./admin.module.scss";

const number = (n) => new Intl.NumberFormat("en-IN").format(n || 0);
const date = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const titles = {
  consultation: "Consultation",
  appointment: "Appointment",
  contact: "Contact enquiry",
  laser: "Laser enquiry",
};
const outcomes = {
  received: "Saved on website",
  attempted: "Submission attempted",
  acknowledged: "API acknowledged",
  failed: "API request failed",
};
function exportLeads(leads) {
  const rows = [
    [
      "Date (IST)",
      "Type",
      "Name",
      "Phone",
      "Email",
      "Department",
      "Page",
      "Delivery signal",
      "Status",
      "Message",
      "Gender",
      "Preferred date",
      "Preferred time",
    ],
    ...leads.map((l) => [
      date(l.at),
      titles[l.type],
      l.name,
      l.mobile,
      l.email,
      l.department,
      l.path,
      outcomes[l.outcome],
      l.status,
      l.details?.message,
      l.details?.gender,
      l.details?.preferredDate,
      l.details?.preferredTime,
    ]),
  ];
  const cell = (value) =>
    `"${String(value || "")
      .replace(/^[=+@\t\r-]/, "'$&")
      .replaceAll('"', '""')}"`;
  const url = URL.createObjectURL(
    new Blob(
      ["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "sansa-leads.csv";
  a.click();
  URL.revokeObjectURL(url);
}
export default function Admin() {
  const requestVersion = useRef(0);
  const [user, setUser] = useState(null),
    [checking, setChecking] = useState(true);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [days, setDays] = useState(30),
    [report, setReport] = useState(null);
  const [tab, setTab] = useState("Overview"),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("All");
  useEffect(() => {
    document.title = "Admin dashboard | SANSA Hospital";
    const meta = document.querySelector('meta[name="robots"]');
    const previous = meta?.content;
    if (meta) meta.content = "noindex, nofollow";
    adminRequest("/session")
      .then(setUser)
      .catch((e) => {
        if (e.status !== 401) setError(e.message);
      })
      .finally(() => setChecking(false));
    return () => {
      if (meta) meta.content = previous;
    };
  }, []);
  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    setBusy(true);
    setError("");
    try {
      const next = await adminRequest(`/report?days=${days}`);
      if (version === requestVersion.current) setReport(next);
    } catch (e) {
      if (version !== requestVersion.current) return;
      setError(e.message);
      if (e.status === 401) {
        setUser(null);
        setReport(null);
      }
    } finally {
      if (version === requestVersion.current) setBusy(false);
    }
  }, [days]);
  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);
  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      setUser(
        await adminRequest("/login", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(form)),
        }),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await adminRequest("/logout", { method: "POST", body: "{}" });
      requestVersion.current++;
      setUser(null);
      setReport(null);
    } catch (e) {
      setError(e.message);
    }
  }
  async function updateLead(id, next) {
    setBusy(true);
    setError("");
    try {
      await adminRequest(`/leads/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (checking)
    return (
      <main className={s.login}>
        <p role="status">Connecting to SANSA dashboard…</p>
      </main>
    );
  if (!user)
    return (
      <main className={s.login}>
        <div className={s.loginCard}>
          <Link to="/" className={s.brand}>
            SANSA <span>HOSPITAL</span>
          </Link>
          <span className={s.eyebrow}>Hospital administration</span>
          <h1>Welcome back.</h1>
          <p>Sign in to monitor your website and manage enquiries.</p>
          <form onSubmit={login}>
            <label>
              Username
              <input name="username" autoComplete="username" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <button disabled={busy}>
              {busy ? "Signing in…" : "Sign in securely"}
              <FiArrowUpRight />
            </button>
          </form>
          <p className={s.muted}>
            Access is restricted to authorised hospital staff.
          </p>
        </div>
      </main>
    );
  const leads = (report?.leads || []).filter(
    (l) =>
      (status === "All" || l.status === status) &&
      `${l.name} ${l.mobile} ${l.email} ${l.department}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const max = Math.max(1, ...(report?.daily || []).map((d) => d.views));
  return (
    <div className={s.dashboard}>
      <aside className={s.sidebar}>
        <Link to="/" className={s.brand}>
          SANSA <span>HOSPITAL</span>
        </Link>
        <p className={s.eyebrow}>Website intelligence</p>
        <nav aria-label="Dashboard sections">
          {[
            ["Overview", FiActivity],
            ["Pages & traffic", FiUsers],
            ["Forms & leads", FiFileText],
          ].map(([name, Icon]) => (
            <button
              key={name}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => setTab(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className={s.sidebarBottom}>
          <p>
            Signed in as <strong>{user.username}</strong>
          </p>
          <button onClick={logout}>
            <FiLogOut />
            Sign out
          </button>
          <Link to="/">
            View website <FiArrowUpRight />
          </Link>
        </div>
      </aside>
      <main className={s.content}>
        <header className={s.header}>
          <div>
            <span className={s.eyebrow}>SANSA Hospital · Admin</span>
            <h1>{tab}</h1>
            <p>Your website, at a glance.</p>
          </div>
          <div className={s.actions}>
            <label>
              Period
              <select
                value={days}
                onChange={(e) => {
                  setReport(null);
                  setDays(Number(e.target.value));
                }}
              >
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
                <option value={180}>Last 180 days</option>
              </select>
            </label>
            <button onClick={refresh} disabled={busy}>
              <FiRefreshCw />
              Refresh
            </button>
          </div>
        </header>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        {busy && (
          <p role="status" className={s.muted}>
            Updating dashboard…
          </p>
        )}
        {!report && !busy && (
          <section className={s.panel}>
            <h2>Could not load statistics</h2>
            <p>Check the dashboard API connection and refresh to try again.</p>
          </section>
        )}
        {report && (
          <>
            <div className={s.metrics}>
              {[
                ["Page views", report.totals.pageviews, FiActivity],
                ["Unique visitors", report.totals.visitors, FiUsers],
                ["Visits", report.totals.sessions, FiActivity],
                ["Leads captured", report.totals.leads, FiFileText],
                ["Form attempts", report.totals.attempts, FiFileText],
                ["Phone clicks", report.totals.calls, FiPhone],
              ].map(([label, value, Icon]) => (
                <article key={label} className={s.metric}>
                  <Icon />
                  <p>{label}</p>
                  <strong>{number(value)}</strong>
                </article>
              ))}
            </div>
            {tab === "Overview" && (
              <>
                <section className={s.panel}>
                  <div className={s.panelHeading}>
                    <div>
                      <h2>Traffic over time</h2>
                      <p>Daily page views · UTC dates</p>
                    </div>
                    <span className={s.badge}>Last {days} days</span>
                  </div>
                  {report.totals.pageviews ? (
                    <>
                      <div
                        className={s.chart}
                        role="img"
                        aria-label={`Daily page views, ${number(report.totals.pageviews)} total. Detailed daily figures follow.`}
                      >
                        {report.daily.map((d) => (
                          <div
                            className={s.barSlot}
                            key={d.date}
                            title={`${d.date}: ${d.views} views, ${d.visitors} visitors`}
                          >
                            <div
                              style={{
                                height: `${(d.views / max) * 100}%`,
                                minHeight: d.views ? 3 : 0,
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div className={s.chartLabels}>
                        <span>{report.daily[0]?.date}</span>
                        <span>{report.daily.at(-1)?.date}</span>
                      </div>
                      <details>
                        <summary>View daily figures</summary>
                        <div className={s.tableWrap}>
                          <table>
                            <thead>
                              <tr>
                                <th>Date (UTC)</th>
                                <th>Views</th>
                                <th>Visitors</th>
                              </tr>
                            </thead>
                            <tbody>
                              {report.daily.map((d) => (
                                <tr key={d.date}>
                                  <td>{d.date}</td>
                                  <td>{d.views}</td>
                                  <td>{d.visitors}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    </>
                  ) : (
                    <div className={s.empty}>
                      No visits recorded yet. Traffic appears here after the
                      tracking backend is connected and people visit the
                      website.
                    </div>
                  )}
                </section>
                <div className={s.twoColumns}>
                  {[
                    ["Traffic sources", report.sources],
                    ["Devices", report.devices],
                  ].map(([title, items]) => (
                    <section className={s.panel} key={title}>
                      <h2>{title}</h2>
                      {items.length ? (
                        items.map((item) => (
                          <div className={s.breakdown} key={item.name}>
                            <span>{item.name}</span>
                            <strong>{number(item.count)}</strong>
                            <progress
                              max={report.totals.pageviews || 1}
                              value={item.count}
                              aria-label={`${item.name} page views`}
                            />
                          </div>
                        ))
                      ) : (
                        <p className={s.empty}>No data yet.</p>
                      )}
                    </section>
                  ))}
                </div>
              </>
            )}
            {tab === "Pages & traffic" && (
              <section className={s.panel}>
                <h2>Performance by page</h2>
                <p>Visitors and visits are deduplicated for each page.</p>
                <div className={s.tableWrap}>
                  <table>
                    <thead>
                      <tr>
                        <th>Page</th>
                        <th>Views</th>
                        <th>Visitors</th>
                        <th>Visits</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.pages.map((p) => (
                        <tr key={p.path}>
                          <td>{p.path}</td>
                          <td>{number(p.views)}</td>
                          <td>{number(p.visitors)}</td>
                          <td>{number(p.sessions)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!report.pages.length && (
                  <p className={s.empty}>No page visits recorded yet.</p>
                )}
              </section>
            )}
            {tab === "Forms & leads" && (
              <>
                <section className={s.panel}>
                  <h2>Form activity</h2>
                  <div className={s.tableWrap}>
                    <table>
                      <thead>
                        <tr>
                          <th>Form</th>
                          <th>Started</th>
                          <th>Attempts</th>
                          <th>Saved on website</th>
                          <th>API acknowledged</th>
                          <th>API failures</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.forms.map((f) => (
                          <tr key={f.name}>
                            <td>{titles[f.name]}</td>
                            <td>{f.starts}</td>
                            <td>{f.attempts}</td>
                            <td>{f.received || 0}</td>
                            <td>
                              {["appointment", "contact"].includes(f.name)
                                ? "Unavailable"
                                : f.acknowledged}
                            </td>
                            <td>
                              {["appointment", "contact"].includes(f.name)
                                ? "Unavailable"
                                : f.errors}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className={s.muted}>
                    Saved-on-website counts confirm database receipt of
                    appointment and contact enquiries. Other activity is
                    reported by the browser. API acknowledgement does not prove
                    email delivery.
                  </p>
                </section>
                <section className={s.panel}>
                  <div className={s.panelHeading}>
                    <div>
                      <h2>Enquiries & leads</h2>
                      <p>
                        {number(leads.length)} shown · latest 1,000 within
                        selected period
                      </p>
                    </div>
                    <button
                      onClick={() => exportLeads(leads)}
                      disabled={!leads.length}
                    >
                      <FiDownload />
                      Export CSV
                    </button>
                  </div>
                  <div className={s.filters}>
                    <label>
                      <FiSearch aria-hidden="true" />
                      <input
                        aria-label="Search leads"
                        placeholder="Search name, phone, email, department"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Filter lead status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {["All", "New", "Contacted", "Booked", "Closed"].map(
                        (v) => (
                          <option key={v}>{v}</option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className={s.tableWrap}>
                    <table>
                      <thead>
                        <tr>
                          <th>Received (IST)</th>
                          <th>Patient / enquiry</th>
                          <th>Department</th>
                          <th>Form / delivery signal</th>
                          <th>Follow-up</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leads.map((l) => (
                          <tr key={l.id}>
                            <td>{date(l.at)}</td>
                            <td>
                              <strong>{l.name}</strong>
                              {l.mobile && (
                                <a href={`tel:${l.mobile}`}>{l.mobile}</a>
                              )}
                              {l.email && <span>{l.email}</span>}
                            </td>
                            <td>{l.department || "—"}</td>
                            <td>
                              {titles[l.type]}
                              <span className={s.muted}>
                                {outcomes[l.outcome]}
                              </span>
                              <span className={s.muted}>{l.path}</span>
                              {l.details?.message && (
                                <details>
                                  <summary>Contact message</summary>
                                  <p style={{ whiteSpace: "pre-wrap" }}>
                                    {l.details.message}
                                  </p>
                                </details>
                              )}
                              {l.details?.preferredDate && (
                                <span>
                                  Preferred: {l.details.preferredDate} ·{" "}
                                  {l.details.preferredTime}
                                </span>
                              )}
                              {l.details?.gender && (
                                <span>{l.details.gender}</span>
                              )}
                            </td>
                            <td>
                              <select
                                aria-label={`Follow-up status for ${l.name}`}
                                value={l.status}
                                disabled={busy}
                                onChange={(e) =>
                                  updateLead(l.id, e.target.value)
                                }
                              >
                                {["New", "Contacted", "Booked", "Closed"].map(
                                  (v) => (
                                    <option key={v}>{v}</option>
                                  ),
                                )}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!leads.length && (
                    <p className={s.empty}>
                      No matching leads. New enquiries will appear here once
                      tracking is connected.
                    </p>
                  )}
                </section>
              </>
            )}
            <footer className={s.footnote}>
              Updated {date(report.generatedAt)} · Records retained for 180
              days. Visitors are estimated from browser identifiers; blockers,
              disabled tracking and cleared storage affect counts.
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
