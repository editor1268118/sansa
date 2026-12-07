import http from "node:http";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createStore } from "./store.mjs";
import { createStaticHandler } from "./static.mjs";
import { createConfiguredStore } from "./database.mjs";
import { validateEnquiry } from "./enquiries.mjs";

export function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function createAdminServer(config) {
  const serveWebsite = config.webRoot
    ? createStaticHandler(config.webRoot)
    : null;
  if (
    !config.passwordHash ||
    !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(config.passwordHash)
  )
    throw new Error(
      "Set ADMIN_PASSWORD_HASH using npm run admin:setup before starting the admin server.",
    );
  if (config.databaseDriver === "mysql" && !config.store)
    throw new Error("Initialize MySQL before creating the server.");
  const store = config.store || createStore(config.database);
  const sessions = new Map(),
    buckets = new Map();
  const allowed = new Set(config.origins);
  const clean = (value, max = 160) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  const validId = (value) =>
    typeof value === "string" && /^[a-zA-Z0-9-]{16,80}$/.test(value);
  const safePath = (value) =>
    /^\/[a-zA-Z0-9/_-]*$/.test(value || "") && !value.startsWith("/admin")
      ? value.slice(0, 180)
      : "/";
  const cookie = (token, age) =>
    `sansa_admin=${token}; HttpOnly; SameSite=Lax; Path=/admin-api; Max-Age=${age}${config.secure ? "; Secure" : ""}`;
  const limit = (ip, type, max, duration) => {
    const key = `${ip}:${type}`,
      now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.until < now) {
      entry = { count: 0, until: now + duration };
      buckets.set(key, entry);
    }
    return ++entry.count > max;
  };
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, value] of sessions)
      if (value.expires < now) sessions.delete(key);
    for (const [key, value] of buckets)
      if (value.until < now) buckets.delete(key);
    Promise.resolve()
      .then(() => store.prune())
      .catch(() =>
        console.error(
          "Dashboard retention cleanup failed; check the database connection.",
        ),
      );
  }, 3600000);
  timer.unref();
  Promise.resolve()
    .then(() => store.prune())
    .catch(() =>
      console.error(
        "Dashboard retention cleanup failed; check the database connection.",
      ),
    );
  const server = http.createServer(async (req, res) => {
    if (
      serveWebsite &&
      !new URL(req.url, "http://localhost").pathname.startsWith("/admin-api")
    )
      return serveWebsite(req, res);
    const origin = req.headers.origin;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Content-Type", "application/json");
    const reply = (status, data) => {
      res.writeHead(status);
      res.end(JSON.stringify(data));
    };
    if (origin && !allowed.has(origin))
      return reply(403, { error: "Origin not allowed" });
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PATCH, OPTIONS",
      );
      return reply(204, {});
    }
    const url = new URL(req.url, "http://localhost");
    const ip =
      config.trustProxy &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      )
        ? clean(req.headers["x-real-ip"], 80) || req.socket.remoteAddress
        : req.socket.remoteAddress;
    if (limit(ip, "request", 600, 60000))
      return reply(429, { error: "Too many requests; try again shortly." });
    const token = (req.headers.cookie || "")
      .split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith("sansa_admin="))
      ?.slice(12);
    const sessionKey = token
      ? createHash("sha256").update(token).digest("hex")
      : "";
    const authenticated = sessions.get(sessionKey)?.expires > Date.now();
    let body = {};
    try {
      if (["POST", "PATCH"].includes(req.method)) {
        if (
          !origin ||
          !allowed.has(origin) ||
          !req.headers["content-type"]?.startsWith("application/json")
        )
          return reply(403, { error: "A trusted JSON request is required." });
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (Buffer.byteLength(raw) > 16384)
            return reply(413, { error: "Request too large" });
        }
        body = JSON.parse(raw || "{}");
        if (!body || Array.isArray(body) || typeof body !== "object")
          throw new Error("Invalid input");
      }
      if (url.pathname === "/admin-api/enquiry" && req.method === "POST") {
        if (limit(ip, "enquiry", 20, 60000))
          return reply(429, {
            error: "Too many requests. Please wait a minute or call our team.",
          });
        const result = validateEnquiry(body);
        if (result.error) return reply(400, { error: result.error });
        await store.lead({ ...result.lead, path: safePath(body.path) });
        return reply(202, { received: true, id: result.lead.id });
      }
      if (url.pathname === "/admin-api/login" && req.method === "POST") {
        if (limit(ip, "login", 8, 900000))
          return reply(429, {
            error: "Too many login attempts. Try again in 15 minutes.",
          });
        const [salt, expected] = config.passwordHash.split(":");
        const actual = scryptSync(clean(body.password, 512), salt, 64);
        if (
          clean(body.username) !== config.username ||
          !timingSafeEqual(actual, Buffer.from(expected, "hex"))
        )
          return reply(401, { error: "Incorrect username or password." });
        const next = randomBytes(32).toString("hex");
        if (sessionKey) sessions.delete(sessionKey);
        sessions.set(createHash("sha256").update(next).digest("hex"), {
          expires: Date.now() + 8 * 3600000,
        });
        res.setHeader("Set-Cookie", cookie(next, 8 * 3600));
        return reply(200, { username: config.username });
      }
      if (url.pathname === "/admin-api/event" && req.method === "POST") {
        if (
          !validId(body.visitor) ||
          !validId(body.session) ||
          ![
            "pageview",
            "form_start",
            "form_submit",
            "form_acknowledged",
            "form_error",
            "phone_click",
          ].includes(body.kind)
        )
          return reply(400, { error: "Invalid event" });
        if (limit(ip, "ingest", 180, 60000))
          return reply(429, { error: "Event limit reached" });
        await store.event({
          kind: body.kind,
          visitor: body.visitor,
          session: body.session,
          path: safePath(body.path),
          source: clean(body.source, 80) || "Direct",
          device: ["Mobile", "Tablet", "Desktop"].includes(body.device)
            ? body.device
            : "Desktop",
          form: ["consultation", "appointment", "contact", "laser"].includes(
            body.form,
          )
            ? body.form
            : "",
        });
        return reply(202, { recorded: true });
      }
      if (url.pathname === "/admin-api/lead" && req.method === "POST") {
        if (
          !validId(body.id) ||
          !["consultation", "appointment", "contact", "laser"].includes(
            body.type,
          ) ||
          !["attempted", "acknowledged", "failed"].includes(body.outcome) ||
          !clean(body.name)
        )
          return reply(400, { error: "Invalid lead" });
        if (limit(ip, "lead", 20, 60000))
          return reply(429, { error: "Lead limit reached" });
        await store.lead({
          id: body.id,
          type: body.type,
          name: clean(body.name),
          mobile: clean(body.mobile, 30),
          email: clean(body.email, 254),
          department: clean(body.department, 80),
          path: safePath(body.path),
          outcome: body.outcome,
        });
        return reply(202, { recorded: true });
      }
      if (!authenticated)
        return reply(401, { error: "Please sign in to continue." });
      if (url.pathname === "/admin-api/session" && req.method === "GET")
        return reply(200, { username: config.username });
      if (url.pathname === "/admin-api/logout" && req.method === "POST") {
        sessions.delete(sessionKey);
        res.setHeader("Set-Cookie", cookie("", 0));
        return reply(200, { signedOut: true });
      }
      if (url.pathname === "/admin-api/report" && req.method === "GET") {
        const days = Number(url.searchParams.get("days") || 30);
        if (![7, 30, 90, 180].includes(days))
          return reply(400, { error: "Invalid date range" });
        return reply(200, await store.report(days));
      }
      if (
        url.pathname.startsWith("/admin-api/leads/") &&
        req.method === "PATCH"
      ) {
        if (!["New", "Contacted", "Booked", "Closed"].includes(body.status))
          return reply(400, { error: "Invalid lead status" });
        return reply(
          (await store.status(url.pathname.split("/").at(-1), body.status))
            ? 200
            : 404,
          { status: body.status },
        );
      }
      return reply(404, { error: "Not found" });
    } catch (error) {
      console.error("Admin request failed:", error.message);
      if (!res.headersSent)
        reply(error instanceof SyntaxError ? 400 : 503, {
          error: "Unable to process request. Please try again shortly.",
        });
    }
  });
  server.headersTimeout = 15000;
  server.requestTimeout = 20000;
  server.on("close", () => {
    clearInterval(timer);
    Promise.resolve()
      .then(() => store.close())
      .catch(() => console.error("Dashboard database shutdown failed."));
  });
  return server;
}
export function configFromEnv() {
  return {
    username: process.env.ADMIN_USER || "admin",
    passwordHash: process.env.ADMIN_PASSWORD_HASH,
    database: process.env.ADMIN_DATABASE || "server/data/sansa.sqlite",
    databaseDriver:
      process.env.ADMIN_DB_DRIVER ||
      (process.env.DB_NAME || process.env.NODE_ENV === "production"
        ? "mysql"
        : "sqlite"),
    mysql: {
      host: process.env.DB_HOST || "127.0.0.1",
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ...(process.env.DB_SSL_CA
        ? {
            ssl: {
              ca: process.env.DB_SSL_CA.replaceAll("\\n", "\n"),
              rejectUnauthorized: true,
            },
          }
        : {}),
      ...(process.env.DB_SERVER_PUBLIC_KEY
        ? {
            serverPublicKey: process.env.DB_SERVER_PUBLIC_KEY.replaceAll(
              "\\n",
              "\n",
            ),
          }
        : {}),
    },
    origins: (
      process.env.ADMIN_ORIGINS ||
      "https://www.sansahospital.com,https://sansahospital.com,http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000"
    )
      .split(",")
      .map((s) => s.trim()),
    secure: process.env.NODE_ENV === "production",
    trustProxy: process.env.ADMIN_TRUST_PROXY === "true",
  };
}
if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const config = configFromEnv();
  const server = createAdminServer({
    ...config,
    store: await createConfiguredStore(config),
  });
  server.listen(
    Number(process.env.ADMIN_PORT || 8787),
    process.env.ADMIN_HOST || "127.0.0.1",
    () =>
      console.log("SANSA admin API listening on port", server.address().port),
  );
}
