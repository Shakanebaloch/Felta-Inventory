// database/inspect_db.js
// Utility script to query and inspect felta_inventory.db from the terminal
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, 'felta_inventory.db');
const db = new DatabaseSync(DB_PATH);

console.log("==================================================");
console.log("📋 Felta Inventory Database Inspection");
console.log(`📂 Database: ${DB_PATH}`);
console.log("==================================================");

// 1. Table Row Counts
console.log("\n1️⃣  TABLE ROW COUNTS:");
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
  const row = db.prepare(`SELECT COUNT(*) as count FROM ${t}`).get();
  console.log(`   ${t.padEnd(22)}: ${row.count}`);
}

// 2. Sample Inventory Items
console.log("\n2️⃣  SAMPLE INVENTORY ITEMS:");
const items = db.prepare(`SELECT id, description, category, total_quantity, serviceable_quantity, status FROM inventory_items LIMIT 4`).all();
console.table(items);

// 3. Core Sets and Component counts
console.log("\n3️⃣  CORE SETS WITH COMPONENT COUNTS:");
const coreSets = db.prepare(`
  SELECT cs.id, cs.description, cs.completion_status, COUNT(c.id) as component_count
  FROM core_sets cs
  LEFT JOIN core_set_components c ON cs.id = c.core_set_id
  GROUP BY cs.id
`).all();
console.table(coreSets);

// 4. Active & Overdue Loans
console.log("\n4️⃣  LOANS SUMMARY:");
const loans = db.prepare(`SELECT id, property_number, borrower_name, status, due_date FROM loans`).all();
console.table(loans);

// 5. Recent Incidents and Repairs
console.log("\n5️⃣  INCIDENTS & REPAIRS LINK:");
const incidentRepairs = db.prepare(`
  SELECT inc.id as incident_id, inc.equipment_description, inc.status as inc_status,
         rep.id as repair_id, rep.technician_name, rep.priority, rep.status as repair_status
  FROM incidents inc
  LEFT JOIN repairs rep ON inc.id = rep.incident_id
`).all();
console.table(incidentRepairs);

db.close();
console.log("\n Inspection complete!");
console.log("==================================================");
