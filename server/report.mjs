export function reportSince(days) {
  return (
    new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10) +
    "T00:00:00.000Z"
  );
}

export function buildReport({
  events,
  leads,
  totalLeads,
  received = [],
  days,
  since,
}) {
  const receivedCounts = Object.fromEntries(
    received.map((row) => [row.type, Number(row.count)]),
  );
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
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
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
      received: received.reduce((sum, row) => sum + Number(row.count), 0),
      formStarts: events.filter((e) => e.kind === "form_start").length,
      attempts: events.filter((e) => e.kind === "form_submit").length,
      acknowledged: events.filter((e) => e.kind === "form_acknowledged").length,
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
    forms: ["consultation", "appointment", "contact", "laser"].map((name) => ({
      name,
      received: receivedCounts[name] || 0,
      starts: events.filter((e) => e.form === name && e.kind === "form_start")
        .length,
      attempts: events.filter(
        (e) => e.form === name && e.kind === "form_submit",
      ).length,
      acknowledged: events.filter(
        (e) => e.form === name && e.kind === "form_acknowledged",
      ).length,
      errors: events.filter((e) => e.form === name && e.kind === "form_error")
        .length,
    })),
    leads: leads.map((lead) => {
      let details = {};
      try {
        details = JSON.parse(lead.details || "{}");
      } catch {
        /* Legacy lead without details. */
      }
      return { ...lead, details };
    }),
  };
}
