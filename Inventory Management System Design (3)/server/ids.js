// server/ids.js
// Collision-safe, never-reused identifiers backed by the id_sequences table.
import { getDb } from './db.js';

// Table names are interpolated into SQL, so only known tables are accepted.
const ID_TABLES = new Set([
  'inventory_items',
  'uploaded_sets',
  'core_sets',
  'core_set_components',
  'loans',
  'loan_follow_ups',
  'incidents',
  'repairs',
  'replacements',
  'audit_logs',
]);

/** Atomically advance and return the counter for a prefix. Call inside a transaction when inserting. */
export function nextSequence(name) {
  const db = getDb();
  db.prepare(
    `INSERT INTO id_sequences (name, last_value) VALUES (?, 1)
     ON CONFLICT(name) DO UPDATE SET last_value = last_value + 1`
  ).run(name);
  return db.prepare('SELECT last_value FROM id_sequences WHERE name = ?').get(name).last_value;
}

export function idExists(table, id) {
  if (!ID_TABLES.has(table)) throw new Error(`Unknown id table: ${table}`);
  return Boolean(getDb().prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id));
}

/**
 * Generate the next id for a prefix, e.g. generateId('INC', 'incidents') -> 'INC-0007'.
 * Numbers only ever go up, so an id is never reused after its record is deleted.
 * Ids that were typed in by hand are skipped over, so a generated id can't collide with one.
 */
export function generateId(prefix, table, width = 4) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const id = `${prefix}-${String(nextSequence(prefix)).padStart(width, '0')}`;
    if (!idExists(table, id)) return id;
  }
  throw new Error(`Could not generate a unique ${prefix} id`);
}
