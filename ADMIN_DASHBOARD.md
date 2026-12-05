# SANSA administration dashboard

The website has a separate `/admin` route with an authenticated dashboard. It includes daily traffic, visitor/visit estimates, per-page counts, referring domains, device categories, phone clicks, form starts/attempts/API responses, enquiry details, follow-up statuses and a CSV export of the filtered leads. It starts with real empty states and contains no seeded production data.

## Run locally

Use Node.js 22.13 or newer with `node:sqlite` support. The existing Node 22.23.2 environment was tested. SQLite may print an experimental-feature notice on Node 22.

```powershell
npm.cmd run admin:setup
npm.cmd run admin:server
```

Setup prints a randomly generated admin password once and writes its scrypt hash to ignored `.env.admin.local`. Store the password in your password manager. Existing credential files are never overwritten. In another terminal, run `npm.cmd run dev`, then open `http://localhost:5173/admin`. Username is `admin`. Vite proxies `/admin-api` to the local backend on port 8787. Omit `VITE_ADMIN_API_URL` from your local environment to use this proxy. If Vite selects another port, add that exact origin to `ADMIN_ORIGINS` and restart the backend.

Records persist in ignored `server/data/sansa.sqlite`. Keep the backend running while browsing the site to collect statistics. Analytics failures never replace the existing form delivery endpoints; native forms wait at most two seconds for capture before continuing to FormSubmit.

## Deploy alongside the existing API

The user selected `api.sansahospital.com` for this backend. No access to that host has been supplied, so live backend installation is still required. The frontend alone cannot create a database or collect shared statistics on static hosting.

For a Linux VPS using Nginx/systemd, reviewed examples are in `server/deploy/`. These are templates to adapt to the current host, not a replacement for its configuration:

1. Install a supported Node version and copy this repository's `server` directory to `/opt/sansa-admin/server`. This API uses Node built-ins; it needs no npm dependencies.
2. Create a dedicated `sansa-admin` service user and group. Generate credentials with `node server/setup.mjs` in a private working directory, and copy the generated hash into a root-owned `/etc/sansa-admin.env` with mode `600`. Use `server/admin.env.example` as the starting configuration, including the exact public website origins. Never use QA credentials.
3. Install the supplied service unit, adjusting the Node binary and paths if needed. `StateDirectory=sansa-admin` creates the private writable database directory. Enable/start the service and verify that it listens only on loopback port 8787.
4. Add only the supplied `/admin-api/` location to the existing HTTPS `api.sansahospital.com` Nginx server block, validate the Nginx configuration, then reload it. Preserve the existing `/api/send-email` service. Set `ADMIN_TRUST_PROXY=true` only with the local proxy overwriting `X-Real-IP` as in the example.
5. Set **`VITE_ADMIN_API_URL=https://api.sansahospital.com`** in the website's build environment and redeploy the frontend. Keep the existing `VITE_RECAPTCHA_SITE_KEY`. Enable SPA fallback so `/admin` serves the Vite app. Add `X-Robots-Tag: noindex, nofollow` for `/admin` in the frontend host if supported; runtime metadata and robots.txt also exclude it.
6. Open `https://www.sansahospital.com/admin`, sign in, visit public pages and confirm the counts. Use the same SANSA domain for the website and API; unrelated preview domains cannot use the production same-site login cookie. Back up SQLite using an online SQLite backup or a stopped service, and restrict backup access.

On managed hosting, use a persistent disk, a single Node instance and an equivalent route/proxy. Do not put the SQLite database on ephemeral or serverless storage. Hosting-specific installation still depends on the API host details.

## How the numbers work

- Traffic is collected after this version and backend are deployed. Historical Google Analytics data is not imported. Admin visits are excluded.
- A visitor is a first-party browser ID. A visit expires after 30 minutes of inactivity within a tab. This estimates browser visits, not identified people. Clearing storage, multiple tabs/devices, bots, blockers and Do Not Track affect totals. Do Not Track skips traffic events; enquiry follow-up capture remains separate.
- Traffic records contain only IDs, path, referring domain, device category, activity type and timestamp. URL queries and contact message contents are not stored. No IP address is written to the database; IP-based limits are held in memory.
- The period includes the current UTC calendar day and preceding days; daily chart buckets use UTC. Enquiry timestamps display in IST. Records expire after 180 days, pruned on startup and hourly.
- Leads contain submitted name, phone/email when supplied, department, source page and browser-reported outcome. Lead list/export shows the newest 1,000 records within the selected period; the headline lead count includes the whole period.
- The API consultation forms record attempts, failures and HTTP-200 acknowledgements. An acknowledgement is **not proof of email delivery**. Appointment/contact submissions leave the site for FormSubmit and are labelled as attempts only. Verifying their delivery needs a signed server-to-server provider integration; none is assumed here.
- Browser-reported events/leads can be blocked or spoofed. They are follow-up aids, not verified patient appointments or a clinical record. Statuses (`New`, `Contacted`, `Booked`, `Closed`) are staff-managed.
- One configured administrator account uses scrypt password hashing, random eight-hour HttpOnly sessions, Secure cookies in production, exact-origin checks and login/request limits. Restarting the backend revokes sessions. Rotate the configured password hash and restart to rotate access. A multi-user/role system is not included.

## Verification

`npm.cmd run admin:test` tests access control, origin rejection, login limits, persistent records, aggregation, deduplication, lead status and logout. `npm.cmd run lint` and `npm.cmd run build` validate the app.

`scripts/admin-qa.mjs` uses the test Vite server on 5174 and a local, in-memory API on 8787 with test-only credentials. It checks login, empty/data states, page counts, persistent status updates, logout, noindex metadata and mobile widths. Evidence is in `docs/qa/admin-results.json` and screenshots. `scripts/forms-qa.mjs` intercepts every production API/FormSubmit request and verifies the existing submission contracts without sending appointments.
