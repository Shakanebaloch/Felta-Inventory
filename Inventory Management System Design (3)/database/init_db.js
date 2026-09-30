// database/init_db.js
// Database initializer using Node.js built-in node:sqlite module
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  USERS_SEED,
  INVENTORY_SEED,
  CORE_SETS_SEED,
  LOANS_SEED,
  INCIDENTS_SEED,
  REPAIRS_SEED,
  REPLACEMENTS_SEED,
  AUDIT_SEED,
  NOTIFICATIONS_SEED
} from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, 'felta_inventory.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

console.log("==================================================");
console.log("🛠️  Initializing Felta Inventory SQLite Database...");
console.log(`📂 Database file: ${DB_PATH}`);
console.log("==================================================");

// Open or create SQLite database
const db = new DatabaseSync(DB_PATH);

// Enable foreign keys and WAL mode
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

// Execute Schema
console.log("\n📄 Applying schema from schema.sql...");
const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
db.exec(schemaSql);
console.log("✅ Schema and triggers created successfully.");

// Seeding Function
console.log("\n🌱 Seeding database records...");

// 1. Users
const insertUser = db.prepare(`
  INSERT OR REPLACE INTO users (id, full_name, email, password_hash, role, contact_number)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const u of USERS_SEED) {
  insertUser.run(u.id, u.full_name, u.email, u.password_hash, u.role, u.contact_number);
}
console.log(`  ✓ Inserted ${USERS_SEED.length} users`);

// 2. Inventory Items
const insertInventory = db.prepare(`
  INSERT OR REPLACE INTO inventory_items (
    id, category, description, brand, serial_number, kit_reference,
    total_quantity, serviceable_quantity, repair_quantity, replace_quantity,
    location, status, accountable_person_id, accountable_person_name,
    acquisition_date, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const it of INVENTORY_SEED) {
  insertInventory.run(
    it.id, it.category, it.description, it.brand, it.serial_number, it.kit_reference,
    it.total_quantity, it.serviceable_quantity, it.repair_quantity, it.replace_quantity,
    it.location, it.status, it.accountable_person_id, it.accountable_person_name,
    it.acquisition_date, it.notes
  );
}
console.log(`  ✓ Inserted ${INVENTORY_SEED.length} general inventory items`);

// 3. Core Sets & Components
const insertCoreSet = db.prepare(`
  INSERT OR REPLACE INTO core_sets (
    id, category, description, brand, location, status, completion_status,
    accountable_person_id, accountable_person_name, acquisition_date, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertComponent = db.prepare(`
  INSERT OR REPLACE INTO core_set_components (
    id, core_set_id, name, category, serial_number, condition, status,
    accountable_person_id, accountable_person_name, acquisition_date, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

let totalComps = 0;
for (const cs of CORE_SETS_SEED) {
  insertCoreSet.run(
    cs.id, cs.category, cs.description, cs.brand, cs.location, cs.status, cs.completion_status,
    cs.accountable_person_id, cs.accountable_person_name, cs.acquisition_date, cs.notes
  );
  for (const cmp of cs.components) {
    insertComponent.run(
      cmp.id, cs.id, cmp.name, cmp.category, cmp.serial_number, cmp.condition, cmp.status,
      cmp.accountable_person_id, cmp.accountable_person_name, cmp.acquisition_date, cmp.notes
    );
    totalComps++;
  }
}
console.log(`  ✓ Inserted ${CORE_SETS_SEED.length} core sets and ${totalComps} child components`);

// 4. Loans
const insertLoan = db.prepare(`
  INSERT OR REPLACE INTO loans (
    id, property_number, item_type, item_name, borrower_name, borrower_id,
    borrower_contact, quantity, purpose, borrow_date, due_date, status,
    return_date, return_condition, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const l of LOANS_SEED) {
  insertLoan.run(
    l.id, l.property_number, l.item_type, l.item_name, l.borrower_name, l.borrower_id,
    l.borrower_contact, l.quantity, l.purpose, l.borrow_date, l.due_date, l.status,
    l.return_date, l.return_condition, l.notes
  );
}
console.log(`  ✓ Inserted ${LOANS_SEED.length} loans`);

// 5. Incidents
const insertIncident = db.prepare(`
  INSERT OR REPLACE INTO incidents (
    id, property_number, equipment_description, category, quantity,
    condition, incident_type, location, status, reported_by_name,
    reported_by_id, notes, reported_date, resolved_date, resolution_notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const inc of INCIDENTS_SEED) {
  insertIncident.run(
    inc.id, inc.property_number, inc.equipment_description, inc.category, inc.quantity,
    inc.condition, inc.incident_type, inc.location, inc.status, inc.reported_by_name,
    inc.reported_by_id, inc.notes, inc.reported_date, inc.resolved_date, inc.resolution_notes
  );
}
console.log(`  ✓ Inserted ${INCIDENTS_SEED.length} incidents`);

// 6. Repairs
const insertRepair = db.prepare(`
  INSERT OR REPLACE INTO repairs (
    id, incident_id, property_number, equipment_description, category,
    quantity, technician_name, priority, status, filed_date,
    estimated_return, completed_date, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const r of REPAIRS_SEED) {
  insertRepair.run(
    r.id, r.incident_id, r.property_number, r.equipment_description, r.category,
    r.quantity, r.technician_name, r.priority, r.status, r.filed_date,
    r.estimated_return, r.completed_date, r.notes
  );
}
console.log(`  ✓ Inserted ${REPAIRS_SEED.length} repair records`);

// 7. Replacements
const insertReplacement = db.prepare(`
  INSERT OR REPLACE INTO replacements (
    id, incident_id, property_number, equipment_description, category,
    quantity, reason, status, requested_by_name, approved_by_id,
    filed_date, notes
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const rep of REPLACEMENTS_SEED) {
  insertReplacement.run(
    rep.id, rep.incident_id, rep.property_number, rep.equipment_description, rep.category,
    rep.quantity, rep.reason, rep.status, rep.requested_by_name, rep.approved_by_id,
    rep.filed_date, rep.notes
  );
}
console.log(`  ✓ Inserted ${REPLACEMENTS_SEED.length} replacement records`);

// 8. Audit Logs
const insertAudit = db.prepare(`
  INSERT OR REPLACE INTO audit_logs (
    id, module, action, affected_item, property_number, status, details,
    before_state, after_state, user_name, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const a of AUDIT_SEED) {
  insertAudit.run(
    a.id, a.module, a.action, a.affected_item, a.property_number, a.status, a.details,
    a.before_state, a.after_state, a.user_name, a.created_at
  );
}
console.log(`  ✓ Inserted ${AUDIT_SEED.length} audit logs`);

// 9. Notifications
const insertNotif = db.prepare(`
  INSERT OR REPLACE INTO notifications (
    id, user_id, title, message, link, is_read
  ) VALUES (?, ?, ?, ?, ?, ?)
`);
for (const n of NOTIFICATIONS_SEED) {
  insertNotif.run(n.id, n.user_id, n.title, n.message, n.link, n.is_read);
}
console.log(`  ✓ Inserted ${NOTIFICATIONS_SEED.length} notifications`);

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
  'audit_logs',
  'notifications'
];

for (const t of tables) {
  const countRow = db.prepare(`SELECT COUNT(*) as count FROM ${t}`).get();
  console.log(`  • ${t.padEnd(22)} : ${countRow.count} rows`);
}

db.close();
console.log("\n✨ Database initialization completed successfully!");
console.log("==================================================");
