# Felta Inventory — Developer Notes

How the system is put together, the rules that are not obvious from reading the code, and what is still untidy.
For users: **README.md** (install and run) and **docs/USER-GUIDE.md** (how to use it).

- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Working on it](#working-on-it)
- [Server internals](#server-internals)
- [Frontend](#frontend)
- [Set → coreset workflow](#set--coreset-workflow)
- [Database rules you must follow](#database-rules-you-must-follow)
- [Settings](#settings)
- [Building and handing over a release](#building-and-handing-over-a-release)
- [Conventions and gotchas](#conventions-and-gotchas)
- [API reference](#api-reference)
- [Cleanup (Phase 7)](#phase-7-cleanup--done)
- [Remaining notes](#remaining-notes)

---

## Architecture

One Node.js process, one SQLite file, no database server and **no runtime dependencies**.

```
 browser ──HTTP──▶  server/main.js ─┬─ /api/*  ─▶ server/app.js ─▶ node:sqlite ─▶ database/felta_inventory.db
 (React app)         127.0.0.1:3001 └─ others  ─▶ dist/  (the built React app, single-page routing)
```

- **Frontend:** React 19, React Router, Tailwind v4, Recharts, built by Vite into `dist/`.
- **Backend:** plain `node:http`, no framework. It uses Node's built-in `node:sqlite`, its own JWT/scrypt code (`server/auth.js`) and its own
  small validation library (`server/zod.js`, a Zod-compatible subset). All former `express`/`cors`/`jsonwebtoken`/`bcryptjs`/npm `zod`/Prisma
  dependencies were removed in the Phase 7 cleanup.
- **Single user, single computer.** One account, no roles. The server listens on `127.0.0.1` only.
- **Requires Node.js 22.13+** (`node:sqlite` is unflagged from there). `server/index.js` checks this and explains if it is too old.

## Repository layout

```
server/
  index.js          entry: Node version check, reads .env, starts main.js
  main.js           HTTP server: static files, security headers, Host check, auto-backup start, clean shutdown
  app.js            the API: auth gate, every route, login throttling
  auth.js           JWT (HS256) signing/verifying, scrypt passwords, signing-key handling
  db.js             opens the database, applies schema.sql, creates the account on first run, nested transactions
  ids.js            never-reused ids (PROP-0001, INC-0001 ...) from a counter table
  audit.js          logAudit(): throws on failure, so call it inside the transaction it describes
  stock.js          stock rules (see below)
  backup.js         create / inspect / restore / prune backups, automatic schedule
  backup-routes.js  /api/backups/*
  schemas.js        request validation (zod.js)
  errors.js         HttpError + translation of SQLite constraint errors
  open-browser.js   open a URL / folder in the OS
database/
  schema.sql        THE schema (idempotent; applied on every start)
  seed.js           the first-run account (name/email/password, overridable by env)
  init_db.js        optional: prepare a database by hand
  reset_password.js forgotten-password tool
  inspect_db.js     quick row counts + sample rows in the terminal
src/
  app/routes.tsx    routes + auth guard
  features/         one file per page (Dashboard, Inventory, Loans, Incidents, AuditLogs, Backups, Settings, Login, Logout)
  layouts/MainLayout.tsx   sidebar, header, mobile menu, default-password banner
  components/       NotificationBell, RequireAuth, PrintHeader, ui/* (Card, Table, Modal, Button, Badge, SearchInput, EmptyRow, ErrorBanner)
  lib/api.ts        API client (token, central 401 handling, upload/download)
  lib/utils.ts      dates (local calendar), search matching, CSV export, formatting
scripts/            shortcut installer, icon builder, release builder
tests/              node:test suite (runs the real API against temp SQLite/dbs)
docs/               USER-GUIDE.md, DEVELOPER.md
start-felta.bat, stop-felta.bat, install-shortcut.bat, remove-shortcuts.bat    the client's launcher files
```

## Working on it

```
npm install            # build tools only (the server needs nothing)
npm run dev            # Vite dev server with the API mounted as middleware (see vite.config.ts); live reload
npm run build          # type-check is separate:  node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
npm start              # the real standalone server (serves dist/)
node database/init_db.js          # (re)prepare a database; delete database/felta_inventory.db first for a clean slate
node database/reset_password.js   # reset the password
```

- The dev server mounts the same `handleApiRequest`, but **not** `main.js`, so the Host check, security headers, static serving and
  **automatic backups are not active under `npm run dev`**. Test those with `npm start`.
- On Windows PowerShell, `npx` may be blocked by the execution policy. Call tools through Node instead:
  `node node_modules/typescript/bin/tsc ...`, `node node_modules/vite/bin/vite.js build`.
- Run the automated suite with `npm test` (node:test; each file boots the real API against a throwaway SQLite
  database in a temp dir). It covers auth, inventory CRUD/validation, loan stock bookkeeping, incident stock holds,
  and backup create/list/restore. Add tests there when you change server behaviour.

## Server internals

### Request flow (`app.js`)

1. `OPTIONS` is answered with an empty 204 and **no CORS headers, on purpose**: the app and API share one origin, and without CORS other
   websites cannot talk to the local server. Do not add `Access-Control-Allow-*` headers.
2. **Auth gate:** every route except `POST /auth/login` and `GET /health` needs a valid bearer token. It is one check, before any routing, so a new
   route cannot be left open by accident.
3. Routes are matched by `pathname` and `method`. Failures are thrown as `HttpError(status, message, details?)` and answered by the single `catch`
   at the bottom; SQLite constraint failures are translated to 400/409 by `describeDbError`. Anything else is a 500.
4. `parseBody` caps JSON bodies at 1 MB and joins raw bytes before decoding (so multi-byte characters survive chunk boundaries).

### Transactions and the audit log

- `transaction(fn)` (`db.js`) runs a **synchronous** function in a transaction; nested calls become savepoints. Never `await` inside it.
- **Every change and its audit entry must commit together.** `logAudit` throws on failure, so call it *inside* the same `transaction(...)` as the change.
  A rejected request (validation error, "not enough stock") writes nothing, including no audit row.
- The audit module list is fixed by a `CHECK` in `schema.sql` (`Inventory, Loans, Incidents, Repairs, Replacements, Account`).
  Backup, password and sign-in events use `Account`.

### Ids

`generateId('INC', 'incidents')` returns `INC-0001`, `INC-0002`, … from the `id_sequences` table. Numbers only go up, so an id is never reused after a delete,
and ids typed in by hand are skipped over. Core-set component ids use a per-set counter (`CS-0001-01`, …). Users may type their own property number; uniqueness is
checked across items, sets and components together (`resolveAsset`).

### Stock model (`stock.js`) — read this before changing anything about quantities

An inventory item always satisfies **`total = serviceable + repair + replace`** (a `CHECK` in the schema).

- **Loans** take units out of `serviceable` **and** `total` and put them back on return (`lendUnits` / `receiveUnits`). Core sets and components are lent
  one at a time; their `status` changes (`Out of Stock` / `Borrowed`) instead.
- **Incidents, repairs and replacements** move units between `serviceable` and the `repair` / `replace` buckets. Which record is responsible for which units
  is stored in **`stock_holds`**, and every status/quantity edit is *release what this record held, then hold what it should hold now* (`syncStockHold`).
  That is what stops quantities drifting, and it makes edits and deletes symmetric.
- **Ownership rule:** an open incident holds its units. A repair or replacement **linked to an incident holds nothing** (the incident does), so units are never
  counted twice; a **standalone** repair/replacement holds its own. Linked records always mirror their incident's item and quantity. A linked record being opened
  or completed drives the incident's status (`cascadeToIncident`): completing the last open one resolves the incident, which releases the units.
- Core sets and components have no quantity buckets; incidents on them are recorded without stock effects.
- Stock `status` is always derived (`stockStatus`: 0 → Out of Stock, ≤ 5 → Low Stock, else In Stock). Clients cannot set it.

If you touch this area, re-test at least: borrow beyond stock, double return, editing quantities of an open incident, a linked repair completing, deleting an incident
that has a linked open repair (the repair must take over the hold), and that `total = s + r + p` holds afterwards.

### Authentication (`auth.js`)

- scrypt password hashes (`scrypt$salt$hash`); HS256 JWTs valid 7 days. No other hash formats are accepted.
- The signing key comes from `JWT_SECRET` (≥ 32 chars) or, if unset, is generated once into `database/.jwt_secret`. There is no built-in fallback key.
- Login throttling is in memory and global (10 failures → 5 minutes). Environment overrides exist mainly for testing.
- A restore signs the user out on purpose: the restored database has its own account/password.

### Backups (`backup.js`, `backup-routes.js`)

- Made with `VACUUM INTO` (consistent while the database is live; a plain copy of a WAL database can miss the newest writes). Written as `*.partial`, integrity-checked,
  then renamed, so a half-written file never looks like a backup.
- File names are strict (`felta-YYYY-MM-DD_HHMMSS[_n]-<auto|manual|pre-restore|imported>.db`); anything else is rejected, which is also what blocks path tricks.
- **Restore order matters:** validate the file (integrity, is-Felta, same table layout) → take a `pre-restore` backup → close the database → copy to a staging file →
  delete stale `-wal`/`-shm` → atomic rename → reopen. A leftover WAL from the old database must never be applied to the new file.
- Automatic schedule: every 30 min it checks; it makes a backup if something changed since the last automatic one **and** the last is ≥ 4 h old.
  Retention: all automatic backups for 2 days, then the newest per day to 30 days; `pre-restore` keeps 5; manual and imported are never auto-deleted.
- Started by `main.js` only (not by `npm run dev`).

### The standalone server (`main.js`)

- Binds `127.0.0.1` by default. While loopback-only it rejects any request whose `Host` is not `localhost` / `127.0.0.1` / `[::1]` (DNS-rebinding defence).
- Static files: resolved inside `dist/` only; a missing file with an extension is a 404, a missing extension-less path gets the app (`index.html`); hashed assets are cached
  `immutable`, everything else `no-cache`. Security headers on every response.
- Port already in use: if the thing on it answers `GET /api/health` as Felta, it opens the browser to it and exits 0; otherwise it explains and exits 1.
- On a clean stop it checkpoints the write-ahead log and closes the database.

## Frontend

- **Routing/auth:** `src/app/routes.tsx`; `RequireAuth` redirects to `/login` when there is no token. `api.ts` turns any 401 (except a failed login) into "session expired → login".
- **Errors:** every page shows the server's own message (`ErrorBanner`). The server's messages are written to be read by the user — keep them plain.
- **Dates:** always the **local** calendar. Never use `new Date().toISOString().slice(0, 10)` for "today" (that is UTC and is a day off for hours at a time in
  positive-offset time zones). Use `localDate()` in `lib/utils.ts` (client) and `today()` / `daysFromToday()` in `server/db.js` (server). Stored timestamps are UTC ISO; show them with `formatDateTime`.
- **Lists:** Inventory, Loans and Incidents load everything and filter in the browser (`matchesSearch`); **Audit Logs filters on the server** because it grows without limit.
- **Printing** relies on `@media print` rules in `index.css` plus `print:` utility classes (the on-screen layout is a fixed-height scrolling container, which would otherwise print one screenful).
- **CSV export** (`downloadCsv`) writes a UTF-8 BOM and neutralises cells starting with `= + - @` (spreadsheet formula injection).
- Conventions: Tailwind v4 utilities, **default exports** for components, double quotes for strings containing apostrophes.

## Set → coreset workflow

The redesigned Inventory starts with a PDF upload, not a general-items list.

- **New tables (additions only):** `uploaded_sets`, `set_parts`, `set_documents`, `set_coresets`.
  The original PDF is a BLOB in `set_documents`, so it is included in database backups automatically.
  `set_coresets` links to the **unchanged** `core_sets` table, so loans, incidents and stock holds keep using the same `CS-####` ids.
- **Routes:** `server/set-routes.js` handles `/api/sets` (upload/list), `/api/sets/:id` (details/delete),
  `/api/sets/:id/document` (PDF), `/api/sets/:id/parts` (save reviewed extraction), and
  `/api/sets/:id/coresets[/:csId]` (create/edit/delete a coreset). Deleting a set is refused while it has coresets;
  deleting a coreset is refused while it has loan or incident history.
- **Extraction is browser-only:** `src/lib/pdfExtract.ts` uses pdf.js for text layers and Tesseract.js for scanned pages.
  Pure parsing lives in `src/lib/pdfParse.js` (plain JS, covered by Node tests); it groups text items into visual lines so
  quantity/name columns work, and accepts `10x`, `10 ×`, `Qty`, `pcs` and leading-number layouts. Tesseract's worker, WASM core
  and English traineddata are checked into `public/tess/`, so no CDN or network access is needed.
  Speed: the OCR worker pool is warmed up on idle after sign-in, scanned pages are OCR'd in small memory-safe batches (up to
  three workers), pages that yield no parts are retried once at higher resolution, and non-empty results are cached by SHA-256
  fingerprint in `src/lib/pdfCache.js` (bump `PARSER_VERSION` when parsing rules change). Empty results are never cached, and
  short documents with a text layer but no matches get an automatic OCR pass.
  The dialog in `src/features/Inventory.tsx` tracks `extracting | ready | empty` explicitly: an empty result offers
  **Try OCR on all pages** (force OCR, ignore cache) and **Enter parts manually**, so a failed heuristic can never leave a
  spinner running. The review dialog is intentional: extraction is a heuristic and must be confirmed by the user.
- **General Inventory was removed from the UI only.** The `inventory_items` table, API and existing rows are untouched so old
  loans, incidents and repairs remain viewable. `Borrowing & Returns` is one route backed by `src/features/Loans.tsx`; `?tab=returns` opens the Returns tab.
- **Audit:** new set/coreset events are logged under the existing `Inventory` module, avoiding a change to the `audit_logs` CHECK constraint.

## Database rules you must follow

1. **`database/schema.sql` is the only schema.** It is applied on every start with `CREATE ... IF NOT EXISTS`, so **new tables, indexes and triggers appear automatically**
   in existing databases.
2. **It never alters an existing table.** Adding a column, changing a `CHECK` (for example a new audit module) or any other change to an existing table does **nothing** to existing databases.
   There is no migration system yet. If you must change an existing table, you need to write a migration (and decide what happens to databases already in the field).
3. **Backups are tied to the exact table definitions.** `inspectBackup` compares each table's `CREATE` statement with what this version of `schema.sql` produces and refuses a
   backup that differs. Consequently **any edit to an existing table's definition — even a comment inside it — makes every older backup unrestorable** until a migration path exists.
   Put new columns/constraints in with a migration, not by editing the old definition silently.
4. Foreign keys are on. `stock_holds` cascades when an inventory item is deleted.
5. A clean development database: stop the server, delete `database/felta_inventory.db*`, start again (or run `node database/init_db.js`).

## Settings

All optional, as environment variables or in a `.env` file next to `start-felta.bat` (see **`.env.example`** for the full, commented list).
`server/index.js` reads `.env` before starting; **real environment variables win over the file**. `stop-felta.bat` also reads `PORT` from `.env`
(plain `PORT=3002`: no spaces around `=`, no quotes needed).

`PORT`, `HOST`, `FELTA_BACKUP_DIR`, `FELTA_AUTO_BACKUP`, `FELTA_LOGIN_MAX_FAILURES`, `FELTA_LOGIN_LOCK_MS`, `JWT_SECRET`,
`FELTA_ADMIN_NAME` / `_EMAIL` / `_CONTACT` / `_PASSWORD` (first run only), and `VITE_API_BASE` (build time only).
`FELTA_OPEN_BROWSER` is set by the launcher (`1` normally, `0` for `/background`); it is not meant for `.env`.

## Building and handing over a release

```
npm run release
```

This builds the app and then runs `scripts/make-release.ps1`, which produces `release/Felta-Inventory-<version>/` and a `.zip` of it. The package contains only what is needed to **run**
Felta: `dist/`, `server/`, the database tools and `schema.sql`, the launcher `.bat` files, the shortcut installer and icon, `.env.example`,
`README.md`, `docs/USER-GUIDE.md`, and a small generated `package.json`. The shipped `README.md` is the **user-facing part only**: the script cuts the
"For developers" section (and its links) out, so keep that heading as the last section of the README. The `.zip` is written entry by entry with forward-slash paths
(PowerShell's built-in zipping uses backslashes, which other systems' unzip tools mishandle). `release/` is git-ignored.

It deliberately leaves out your development database, the signing key, backups, `.env`, `src/`, and `node_modules/` — the script **fails** if any of those slip in.
The client's copy creates its own database and signing key on first start. The generated `package.json` is required: the server's `.js` files are ES modules and Node only knows that
from `"type": "module"`.

Hand-over checklist:

1. `npm run release`, give the client the `.zip`.
2. They unzip it (anywhere, e.g. `C:\Felta`), install Node.js 22.13+ if needed, and double-click `start-felta.bat`.
3. They sign in with `admin@felta.com` / `admin123`, and change the password when prompted.
4. Optionally run `install-shortcut.bat` for a Desktop icon.
5. Show them **Backup & Restore**, and have them **download a backup to a USB drive** regularly.

**Updating a client to a newer release:** stop Felta; keep the whole `database` folder (the data file, `.jwt_secret`, `backups`); replace everything else with the new release;
start. A new release that changes an existing table needs a migration first (see above).

## Conventions and gotchas

- **`.bat` files must be ASCII with CRLF line endings** (`.gitattributes` enforces CRLF). With LF-only endings `goto` labels can misbehave. After editing one,
  confirm every line ends with `\r\n`. Avoid unquoted parentheses inside `( ... )` blocks: a path like `...\Design (3)\` breaks parsing, so use `goto` instead.
- `.ps1` files carry a UTF-8 BOM so Windows PowerShell 5.1 reads them correctly.
- PowerShell mangles quotes in inline `node -e "..."` commands. Put non-trivial scripts in a file.
- `process.exit` in `main.js` paths is deliberate (a failed start must exit non-zero so the launcher shows its "problem" message).
- A deliberate stop (`stop-felta.bat`) leaves `%TEMP%\felta-stopped.flag` so `start-felta.bat` closes quietly instead of reporting a failure.
- `taskkill /F` ends Felta without a clean shutdown; that is safe (SQLite recovers its log), it only skips the final log merge.

## API reference

All routes are under `/api`, JSON in and out, and need `Authorization: Bearer <token>` unless marked public.

| Area | Routes |
|---|---|
| Health | `GET /health` (public) |
| Auth | `POST /auth/login` (public), `GET /auth/me`, `PUT /auth/password` |
| Dashboard | `GET /dashboard/summary`, `/dashboard/queues`, `/dashboard/trends`, `/dashboard/recent-activity`; `GET /alerts` (the bell) |
| Inventory | `GET, POST /inventory`; `GET, PUT, DELETE /inventory/:id` |
| Core sets | `GET, POST /core-sets`; `GET, PUT, DELETE /core-sets/:id`; `PUT, DELETE /components/:id` |
| Loans | `GET, POST /loans`; `GET, PUT, DELETE /loans/:id`; `POST /loans/:id/return`; `GET /loans/:id/follow-ups`; `GET, POST /loan-follow-ups` |
| Incidents | `GET, POST /incidents`; `GET, PUT, DELETE /incidents/:id`; `POST /incidents/:id/resolve` |
| Repairs | `GET, POST /repairs`; `GET, PUT, DELETE /repairs/:id` |
| Replacements | `GET, POST /replacements`; `GET, PUT, DELETE /replacements/:id` |
| Audit | `GET /audit-logs?search&module&status&from&to&limit&offset` (`from` inclusive / `to` exclusive, ISO timestamps) |
| Backups | `GET, POST /backups`; `POST /backups/import` (raw file body); `POST /backups/open-folder`; `GET /backups/:name/preview`, `/download`; `POST /backups/:name/restore` (`{ "confirm": true }`); `DELETE /backups/:name` |

Create/update routes accept both the API field names (`property_number`, `quantity`) and the short names the UI uses (`prop`, `qty`). Errors look like
`{ "error": "message" }`, with `"details": [{ "field", "message" }]` for validation problems.

## Phase 7 cleanup — done

- Removed Prisma (`prisma/`, `@prisma/client`) and the unused `express`, `cors`, `jsonwebtoken`, `bcryptjs`, npm `zod`, and their `@types` packages. The server uses only built-ins plus its own `server/auth.js` / `server/zod.js`.
- Removed `pnpm-lock.yaml` (npm is the single package manager), `.figma/`, `AGENTS.md`-era config, the stub `src/App.tsx`, `server/test_api.js`, `database/api.js`/`api.d.ts`, the `/notifications` API and its table, and the stale `INITIAL_*` mock arrays.
- `vite.config.ts` is now standalone (React + Tailwind + API middleware only); `index.html` is a plain shell; fonts are bundled via `@fontsource-variable/*` instead of Google Fonts.
- Added `npm test` (node:test suite in `tests/`).

## Remaining notes

- Fonts are bundled locally now; there is no external request at runtime.
- **Not built:** loan returns that come back damaged do not automatically create an incident; incidents on core-set components do not change the component's condition.
