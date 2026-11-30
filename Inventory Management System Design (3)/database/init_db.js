// database/init_db.js
// Prepares the database: applies the schema and makes sure the single operator account exists.
// It does NOT insert any demo/operational data. Safe to run any number of times.
//
// (The server does the same thing automatically the first time it starts, so running this by hand is
//  optional — it is mainly useful to reset to a clean state: delete database/felta_inventory.db, run it again.)

import { getDb, closeDb, DB_PATH } from '../server/db.js';

console.log("==================================================");
console.log("🛠️  Initializing Felta Inventory SQLite Database...");
console.log(`📂 Database file: ${DB_PATH}`);
console.log("==================================================");

// Opening the database applies the schema and creates the account if none exists
const db = getDb();

const user = db.prepare('SELECT email FROM users ORDER BY created_at ASC LIMIT 1').get();
console.log(`\n👤 Operator account: ${user ? user.email : '(none)'}`);

// ─── VERIFY INTEGRITY ─────────────────────────────────────────────────────────
console.log("\n🔍 Running Database Integrity Checks...");
const fkCheck = db.prepare("PRAGMA foreign_key_check;").all();
if (fkCheck.length === 0) {
  console.log("  ✅ Foreign key integrity passed (0 violations).");
} else {
  console.warn("  ⚠️ Foreign key violations found:", fkCheck);
}

// Summary Row Counts
console.log("\n📊 Final Table Summary:");
const tables = [
  'users',
  'inventory_items',
  'core_sets',
  'core_set_components',
  'loans',
  'loan_follow_ups',
  'incidents',
  'repairs',
  'replacements',
  'audit_logs'
];

for (const t of tables) {
  const countRow = db.prepare(`SELECT COUNT(*) as count FROM ${t}`).get();
  console.log(`  • ${t.padEnd(22)} : ${countRow.count} rows`);
}

closeDb();
console.log("\n✨ Database initialization completed successfully!");
console.log("==================================================");
