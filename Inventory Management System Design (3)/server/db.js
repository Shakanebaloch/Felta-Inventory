// server/db.js
// SQLite database connection and helper methods
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to SQLite database file
const DB_PATH = path.resolve(__dirname, '../database/felta_inventory.db');
const SCHEMA_PATH = path.resolve(__dirname, '../database/schema.sql');

let dbInstance = null;

export function getDb() {
  if (!dbInstance) {
    // Ensure directory exists
    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    dbInstance = new DatabaseSync(DB_PATH);

    // Enforce required Pragmas
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');

    // Verify and apply schema if tables do not exist
    try {
      const tableCheck = dbInstance.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
      if (!tableCheck && fs.existsSync(SCHEMA_PATH)) {
        const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
        dbInstance.exec(schemaSql);
      }
    } catch (err) {
      console.error('Error verifying database schema:', err);
    }
  }
  return dbInstance;
}

/** Execute a function inside an SQLite transaction */
export function transaction(fn) {
  const db = getDb();
  db.exec('BEGIN TRANSACTION;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/** Format current timestamp as standard ISO 8601 UTC string */
export function nowIso() {
  return new Date().toISOString();
}
