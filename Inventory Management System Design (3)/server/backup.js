// server/backup.js
// Backups of the Felta database: create, list, check, restore, delete, and the automatic schedule.
//
// A backup is ONE ordinary file (felta-YYYY-MM-DD_HHMMSS-<kind>.db). It is made with SQLite's "VACUUM INTO",
// which produces a complete, consistent copy even while the app is running (copying the live file by hand
// can give a half-written or stale copy). The file can be copied to a USB stick and restored later.
//
// Kinds:  auto         made by the schedule (every 4 hours, only if something changed)
//         manual       made by the user with "Create backup now"
//         pre-restore  made automatically just before a restore, so a restore can always be undone
//         imported     a backup file brought in from elsewhere
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { getDb, closeDb, DB_PATH } from './db.js';
import { HttpError } from './errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../database/schema.sql');

/** Where backups are kept. Defaults to a "backups" folder next to the database; FELTA_BACKUP_DIR overrides it. */
export const BACKUP_DIR = process.env.FELTA_BACKUP_DIR
  ? path.resolve(process.env.FELTA_BACKUP_DIR)
  : path.resolve(__dirname, '../database/backups');

export const BACKUP_KINDS = ['auto', 'manual', 'pre-restore', 'imported'];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const AUTO_INTERVAL_MS = 4 * HOUR; // at most one automatic backup per 4 hours
const AUTO_CHECK_MS = 30 * 60 * 1000; // how often the schedule looks
const KEEP_ALL_AUTO_FOR_MS = 2 * DAY; // automatic backups: keep every one for 2 days...
const KEEP_DAILY_AUTO_FOR_MS = 30 * DAY; // ...then one per day up to 30 days old
const KEEP_PRE_RESTORE = 5;

// Tables a real Felta database must have. (Newer helper tables are added automatically when a backup is opened.)
const REQUIRED_TABLES = ['users', 'inventory_items', 'core_sets', 'core_set_components', 'loans', 'incidents', 'repairs', 'replacements', 'audit_logs'];

// ─── Names ─────────────────────────────────────────────────────────────────────

const NAME_RE = /^felta-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(?:_(\d+))?-(auto|manual|pre-restore|imported)\.db$/;
const pad = (n) => String(n).padStart(2, '0');

/** Read a backup file name. Returns null for anything that is not exactly one of ours (which also blocks path tricks). */
export function parseBackupName(name) {
  const m = NAME_RE.exec(String(name));
  if (!m) return null;
  const [, y, mo, d, h, mi, s, , kind] = m;
  return { name, kind, date: new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) };
}

function stamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function uniqueName(kind, date) {
  for (let n = 0; n < 1000; n++) {
    const name = `felta-${stamp(date)}${n ? `_${n}` : ''}-${kind}.db`;
    if (!fs.existsSync(path.join(BACKUP_DIR, name))) return name;
  }
  throw new Error('Could not choose a name for the backup');
}

function ensureDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function describe(parsed) {
  return {
    name: parsed.name,
    kind: parsed.kind,
    created_at: parsed.date.toISOString(),
    size: fs.statSync(path.join(BACKUP_DIR, parsed.name)).size,
  };
}

/** All backups, newest first. */
export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .map(parseBackupName)
    .filter(Boolean)
    .sort((a, b) => b.date - a.date || (a.name < b.name ? 1 : -1))
    .map(describe);
}

/** Full path of a named backup; 400 for a bad name, 404 if it is not there. */
export function backupPath(name) {
  if (!parseBackupName(name)) throw new HttpError(400, 'That is not a valid backup name.');
  const file = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(file)) throw new HttpError(404, 'That backup no longer exists.');
  return file;
}

// ─── Looking inside a database file ────────────────────────────────────────────

const normalizeSql = (sql) => String(sql || '').replace(/\s+/g, ' ').trim();

let referenceTables = null;
/** What each table should look like, taken from the schema this version of Felta creates. */
function getReferenceTables() {
  if (!referenceTables) {
    const mem = new DatabaseSync(':memory:');
    try {
      mem.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
      referenceTables = new Map(
        mem.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => [r.name, normalizeSql(r.sql)])
      );
    } finally {
      mem.close();
    }
  }
  return referenceTables;
}

/** Headline numbers for a database, used to show what a backup (or the live data) contains. */
export function summarize(db) {
  const one = (sql) => db.prepare(sql).get().n;
  const activity = db.prepare('SELECT MAX(created_at) AS last FROM audit_logs').get();
  return {
    items: one('SELECT COUNT(*) AS n FROM inventory_items'),
    coreSets: one('SELECT COUNT(*) AS n FROM core_sets'),
    loansActive: one("SELECT COUNT(*) AS n FROM loans WHERE status != 'Returned'"),
    loansTotal: one('SELECT COUNT(*) AS n FROM loans'),
    incidentsOpen: one("SELECT COUNT(*) AS n FROM incidents WHERE status != 'Resolved'"),
    auditEntries: one('SELECT COUNT(*) AS n FROM audit_logs'),
    lastActivity: activity.last || null,
  };
}

/**
 * Open a database file read-only and decide whether it is a Felta backup that THIS version can restore.
 * Never throws: returns { ok, reason?, summary? }.
 */
export function inspectBackup(file) {
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });

    const integrity = db.prepare('PRAGMA integrity_check').all();
    if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
      return { ok: false, reason: 'This file is damaged (it failed the database integrity check).' };
    }

    const present = new Map(
      db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => [r.name, normalizeSql(r.sql)])
    );
    const missing = REQUIRED_TABLES.filter((t) => !present.has(t));
    if (missing.length > 0) {
      return { ok: false, reason: 'This is a database, but not a Felta one (it is missing: ' + missing.join(', ') + ').' };
    }

    // Every table that exists in both must be built exactly as this version builds it, or restoring it would
    // leave the app running against a different layout than it expects.
    const reference = getReferenceTables();
    const differing = [...present].filter(([name, sql]) => reference.has(name) && reference.get(name) !== sql).map(([name]) => name);
    if (differing.length > 0) {
      return {
        ok: false,
        reason: `This backup was made by a different version of Felta and cannot be restored here (the "${differing[0]}" records are laid out differently).`,
      };
    }

    return { ok: true, summary: summarize(db) };
  } catch (err) {
    return { ok: false, reason: 'This file is not a readable Felta backup. (' + String(err.message || err).replace(/\.$/, '') + ')' };
  } finally {
    try {
      db?.close();
    } catch {
      // nothing to close
    }
  }
}

// ─── Creating ──────────────────────────────────────────────────────────────────

/** Save a backup of the live data right now. */
export function createBackup(kind, { now = new Date() } = {}) {
  if (!BACKUP_KINDS.includes(kind)) throw new Error(`Unknown backup kind: ${kind}`);
  ensureDir();

  const name = uniqueName(kind, now);
  const finalPath = path.join(BACKUP_DIR, name);
  const partial = `${finalPath}.partial`; // never looks like a real backup until it is complete and checked
  fs.rmSync(partial, { force: true });

  try {
    getDb().exec(`VACUUM INTO '${partial.replace(/'/g, "''")}'`);

    const check = new DatabaseSync(partial, { readOnly: true });
    try {
      const result = check.prepare('PRAGMA integrity_check').all();
      if (result.length !== 1 || result[0].integrity_check !== 'ok') {
        throw new Error('The new backup failed its integrity check, so it was discarded.');
      }
    } finally {
      check.close();
    }
    fs.renameSync(partial, finalPath);
  } catch (err) {
    fs.rmSync(partial, { force: true });
    throw err;
  }

  return describe(parseBackupName(name));
}

/** Remove half-written files left behind if the app was closed in the middle of a backup or an upload. */
export function cleanPartials() {
  if (!fs.existsSync(BACKUP_DIR)) return;
  for (const f of fs.readdirSync(BACKUP_DIR)) {
    if (!f.endsWith('.partial')) continue;
    try {
      fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
    } catch {
      // still in use; it will be removed next time
    }
  }
}

// ─── Keeping the folder tidy ───────────────────────────────────────────────────

/**
 * Which backups to delete. Pure (no files touched) so it can be tested.
 *   automatic:   everything from the last 2 days; after that the newest of each day, for 30 days; then nothing
 *   pre-restore: the newest 5
 *   manual, imported: never deleted automatically — the user made or chose them
 */
export function selectBackupsToPrune(backups, now = new Date()) {
  const doomed = [];
  const newestFirst = [...backups].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const keptDays = new Set();
  for (const b of newestFirst.filter((x) => x.kind === 'auto')) {
    const when = new Date(b.created_at);
    const age = now - when;
    if (age < KEEP_ALL_AUTO_FOR_MS) continue;
    if (age > KEEP_DAILY_AUTO_FOR_MS) {
      doomed.push(b.name);
      continue;
    }
    const day = stamp(when).slice(0, 10);
    if (keptDays.has(day)) doomed.push(b.name);
    else keptDays.add(day);
  }

  newestFirst.filter((x) => x.kind === 'pre-restore').slice(KEEP_PRE_RESTORE).forEach((b) => doomed.push(b.name));
  return doomed;
}

export function pruneBackups(now = new Date()) {
  const doomed = selectBackupsToPrune(listBackups(), now);
  for (const name of doomed) {
    try {
      fs.rmSync(path.join(BACKUP_DIR, name), { force: true });
    } catch {
      // try again next time
    }
  }
  return doomed;
}

export function deleteBackup(name) {
  fs.rmSync(backupPath(name));
}

// ─── Importing a file from elsewhere ───────────────────────────────────────────

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'latin1');

/**
 * Add a backup file the user brought from elsewhere (for example from a USB stick).
 * `uploadedPath` must already be inside BACKUP_DIR (so it can be moved, not copied). It is checked first;
 * a file that is not a compatible Felta backup is deleted and the reason is returned as an error.
 */
export function importBackupFile(uploadedPath, { now = new Date() } = {}) {
  try {
    const head = Buffer.alloc(100);
    const fd = fs.openSync(uploadedPath, 'r');
    let read;
    try {
      read = fs.readSync(fd, head, 0, 100, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (read < 100 || !head.subarray(0, 16).equals(SQLITE_MAGIC)) {
      throw new HttpError(400, 'That file is not a Felta backup (it is not a database file).');
    }

    // A copy of a running database taken by hand can be flagged "WAL" without its log file; fold it into one file
    if (head[18] === 2 || head[19] === 2) {
      const raw = new DatabaseSync(uploadedPath);
      try {
        raw.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
      } finally {
        raw.close();
      }
    }

    const info = inspectBackup(uploadedPath);
    if (!info.ok) throw new HttpError(400, info.reason);

    const name = uniqueName('imported', now);
    fs.renameSync(uploadedPath, path.join(BACKUP_DIR, name));
    return { backup: describe(parseBackupName(name)), summary: info.summary };
  } catch (err) {
    fs.rmSync(uploadedPath, { force: true });
    throw err;
  }
}

// ─── Restoring ─────────────────────────────────────────────────────────────────

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Windows can briefly hold a file open (virus scanners, search indexing), so retry a few times. */
function renameWithRetry(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      if (attempt >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      sleepSync(150);
    }
  }
}

/**
 * Replace the live data with a backup.
 *   1. the backup is checked first — a bad file is refused and nothing changes
 *   2. the CURRENT data is saved as a "pre-restore" backup, so the restore can be undone
 *   3. the database is closed, the file swapped in one step, and the database reopened
 * Returns the name of the safety backup.
 */
export function restoreBackup(name) {
  const file = backupPath(name);
  const info = inspectBackup(file);
  if (!info.ok) throw new HttpError(400, info.reason);

  const safety = createBackup('pre-restore');

  const staging = `${DB_PATH}.restoring`;
  closeDb(); // flushes the write-ahead log and releases the file
  try {
    fs.copyFileSync(file, staging);
    // A leftover log file from the OLD database must never be applied to the NEW one
    fs.rmSync(`${DB_PATH}-wal`, { force: true });
    fs.rmSync(`${DB_PATH}-shm`, { force: true });
    renameWithRetry(staging, DB_PATH);
  } catch (err) {
    fs.rmSync(staging, { force: true });
    throw new HttpError(500, `The restore could not be completed, and your current data was left as it was. (${err.message})`);
  } finally {
    getDb(); // reopen whichever database is now in place (and bring its layout up to date)
  }
  return { safety: safety.name, summary: info.summary };
}

// ─── Automatic backups ─────────────────────────────────────────────────────────

/**
 * Make an automatic backup if one is due: something has changed since the last automatic backup AND the
 * last one is at least 4 hours old (or there is none yet). Returns the new backup, or null if none was due.
 */
export function runAutoBackupIfDue({ now = new Date() } = {}) {
  const activity = getDb().prepare('SELECT MAX(created_at) AS last, COUNT(*) AS n FROM audit_logs').get();
  if (!activity.n) return null; // nothing has ever happened, so there is nothing to protect

  const last = listBackups().find((b) => b.kind === 'auto');
  if (last) {
    const lastTime = new Date(last.created_at);
    if (new Date(activity.last) <= lastTime) return null; // nothing has changed since
    if (now - lastTime < AUTO_INTERVAL_MS) return null; // too soon after the last one
  }

  const made = createBackup('auto', { now });
  pruneBackups(now);
  return made;
}

/** Look for work now, and then every 30 minutes for as long as the server runs. */
export function startAutoBackup() {
  if (process.env.FELTA_AUTO_BACKUP === '0') return;
  cleanPartials();

  const tick = () => {
    try {
      const made = runAutoBackupIfDue();
      if (made) console.log(`💾 Automatic backup saved: ${made.name}`);
    } catch (err) {
      console.error('Automatic backup failed:', err.message);
    }
  };
  tick();
  setInterval(tick, AUTO_CHECK_MS).unref();
}
