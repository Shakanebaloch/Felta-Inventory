// server/db.js
// SQLite database connection and helper methods
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SEED_USER } from '../database/seed.js';
import { hashPassword, DEFAULT_PASSWORD } from './auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to SQLite database file. FELTA_DB_PATH overrides it (used by the test-suite and tooling).
export const DB_PATH = process.env.FELTA_DB_PATH
  ? path.resolve(process.env.FELTA_DB_PATH)
  : path.resolve(__dirname, '../database/felta_inventory.db');
const SCHEMA_PATH = path.resolve(__dirname, '../database/schema.sql');

let dbInstance = null;

/**
 * This is a single-user system, so there must always be exactly one account to sign in with.
 * On the very first run (an empty users table) it is created here, so the app works the moment it
 * starts — no separate setup step. Returns the account that was created, or null if one already existed.
 */
function ensureOperatorAccount(db) {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (count > 0) return null;

  db.prepare(`
    INSERT INTO users (id, full_name, email, password_hash, contact_number, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `).run(SEED_USER.id, SEED_USER.full_name, SEED_USER.email, hashPassword(SEED_USER.password), SEED_USER.contact_number);
  return SEED_USER;
}

/**
 * One-time, idempotent migration: an older database stored replacement statuses as
 * 'Pending Approval' / 'Approved' / 'Completed'. The CHECK constraint is now
 * 'Waiting for Replacement' / 'Completed', so rebuild the table and map the values.
 */
/**
 * One-time, idempotent migration: older databases stored core set statuses as
 * 'In Stock' / 'Low Stock' / 'Out of Stock'. Coresets now use 'Available' / 'Borrowed'.
 */
function migrateCoreSetStatus(db) {
  try {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='core_sets'").get();
    if (!row || !row.sql || !row.sql.includes('In Stock')) return;

    db.exec('PRAGMA foreign_keys=OFF;');
    db.exec('BEGIN IMMEDIATE;');
    db.exec('ALTER TABLE core_sets RENAME TO core_sets__old;');
    db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    db.exec(`INSERT INTO core_sets (id, category, description, brand, location, status, completion_status, accountable_person_id, accountable_person_name, acquisition_date, notes, created_at, updated_at)
      SELECT id, category, description, brand, location,
        CASE
          WHEN status = 'Borrowed' OR status = 'Out of Stock' THEN 'Borrowed'
          ELSE 'Available'
        END,
        completion_status, accountable_person_id, accountable_person_name, acquisition_date, notes, created_at, updated_at
      FROM core_sets__old;`);
    db.exec('DROP TABLE core_sets__old;');
    db.exec('COMMIT;');
    db.exec('PRAGMA foreign_keys=ON;');
    console.log('🔧 Migrated core_sets.status to "Available" / "Borrowed"');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    try { db.exec('PRAGMA foreign_keys=ON;'); } catch { /* ignore */ }
    console.error('Core set status migration failed:', err);
    throw err;
  }
}

function migrateReplacementStatus(db) {
  try {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='replacements'").get();
    if (!row || !row.sql || !row.sql.includes('Pending Approval')) return;

    db.exec('PRAGMA foreign_keys=OFF;');
    db.exec('BEGIN IMMEDIATE;');
    db.exec('ALTER TABLE replacements RENAME TO replacements__old;');
    // Recreate `replacements` with the new CHECK (schema.sql is CREATE ... IF NOT EXISTS).
    db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    db.exec(`INSERT INTO replacements (id, incident_id, property_number, equipment_description, category, quantity, reason, status, requested_by_name, approved_by_id, filed_date, notes, created_at, updated_at)
      SELECT id, incident_id, property_number, equipment_description, category, quantity, reason,
        CASE WHEN status IN ('Pending Approval','Approved') THEN 'Waiting for Replacement' ELSE status END,
        requested_by_name, approved_by_id, filed_date, notes, created_at, updated_at
      FROM replacements__old;`);
    db.exec('DROP TABLE replacements__old;');
    db.exec('COMMIT;');
    db.exec('PRAGMA foreign_keys=ON;');
    console.log('🔧 Migrated replacements.status to "Waiting for Replacement" / "Completed"');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    try { db.exec('PRAGMA foreign_keys=ON;'); } catch { /* ignore */ }
    console.error('Replacement status migration failed:', err);
    throw err;
  }
}

export function getDb() {
  if (!dbInstance) {
    // Ensure directory exists
    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    const db = new DatabaseSync(DB_PATH);

    // Enforce required Pragmas
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA journal_mode = WAL;');

    // Apply the schema on every start. It is idempotent (CREATE ... IF NOT EXISTS), so a
    // fresh database is built and an existing one gains any newly added tables/indexes.
    // It never alters existing tables.
    if (fs.existsSync(SCHEMA_PATH)) {
      try {
        db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
      } catch (err) {
        console.error('Error applying database schema:', err);
        throw err;
      }
    }

    migrateCoreSetStatus(db);
    migrateReplacementStatus(db);

    const created = ensureOperatorAccount(db);
    if (created) {
      console.log(`👤 First run: created the account ${created.email}`);
      if (created.password === DEFAULT_PASSWORD) {
        console.log(`   Temporary password: ${DEFAULT_PASSWORD}  (you will be asked to change it after signing in)`);
      }
    }

    dbInstance = db;
  }
  return dbInstance;
}

/** Flush the write-ahead log into the main database file and close it. Called on a clean shutdown. */
export function closeDb() {
  if (!dbInstance) return;
  try {
    dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch (err) {
    console.error('Could not checkpoint the database:', err.message);
  }
  try {
    dbInstance.close();
  } catch {
    // already closed
  }
  dbInstance = null;
}

let transactionDepth = 0;

/**
 * Run a SYNCHRONOUS function inside a transaction. Nested calls become savepoints, so a
 * helper can use transaction() whether or not its caller already opened one.
 * Throwing inside fn rolls everything back (and re-throws).
 */
export function transaction(fn) {
  const db = getDb();
  const outermost = transactionDepth === 0;
  const savepoint = `sp_${transactionDepth}`;

  db.exec(outermost ? 'BEGIN IMMEDIATE;' : `SAVEPOINT ${savepoint};`);
  transactionDepth++;
  try {
    const result = fn(db);
    transactionDepth--;
    db.exec(outermost ? 'COMMIT;' : `RELEASE ${savepoint};`);
    return result;
  } catch (err) {
    transactionDepth--;
    try {
      db.exec(outermost ? 'ROLLBACK;' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint};`);
    } catch (rollbackErr) {
      console.error('Rollback failed:', rollbackErr);
    }
    throw err;
  }
}

/** Format current timestamp as standard ISO 8601 UTC string */
export function nowIso() {
  return new Date().toISOString();
}

/** A date as YYYY-MM-DD in the machine's LOCAL time zone (not UTC, which can be a day off for hours at a time). */
export function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Today's date as YYYY-MM-DD (local time zone) */
export function today() {
  return localDate();
}

/** The date N days from today (negative = in the past) as YYYY-MM-DD (local time zone) */
export function daysFromToday(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}
