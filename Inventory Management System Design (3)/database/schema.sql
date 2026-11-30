PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, -- UUID or custom ID
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT CHECK(role IN ('Admin', 'Custodian', 'Faculty', 'Staff')) DEFAULT 'Staff',
    contact_number TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 2. GENERAL INVENTORY ITEMS
CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY, -- e.g., 'PROP-1042'
    category TEXT CHECK(category IN ('Robotics Kit', 'Controller Hub', 'Sensor', 'Motor', 'Battery', 'Controller', 'Accessory')) NOT NULL,
    description TEXT NOT NULL,
    brand TEXT NOT NULL,
    serial_number TEXT,
    kit_reference TEXT DEFAULT '-',
    total_quantity INTEGER NOT NULL CHECK (total_quantity >= 0),
    serviceable_quantity INTEGER NOT NULL CHECK (serviceable_quantity >= 0),
    repair_quantity INTEGER NOT NULL DEFAULT 0 CHECK (repair_quantity >= 0),
    replace_quantity INTEGER NOT NULL DEFAULT 0 CHECK (replace_quantity >= 0),
    location TEXT NOT NULL,
    status TEXT CHECK(status IN ('In Stock', 'Low Stock', 'Out of Stock')) NOT NULL DEFAULT 'In Stock',
    accountable_person_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    accountable_person_name TEXT,
    acquisition_date TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    CHECK (total_quantity = serviceable_quantity + repair_quantity + replace_quantity)
);

-- 3. CORE SETS (Parent Kits)
CREATE TABLE IF NOT EXISTS core_sets (
    id TEXT PRIMARY KEY, -- e.g., 'CS-0005'
    category TEXT NOT NULL DEFAULT 'Robotics Kit',
    description TEXT NOT NULL,
    brand TEXT NOT NULL,
    location TEXT NOT NULL,
    status TEXT CHECK(status IN ('In Stock', 'Low Stock', 'Out of Stock')) NOT NULL DEFAULT 'In Stock',
    completion_status TEXT CHECK(completion_status IN ('Complete', 'Incomplete')) NOT NULL DEFAULT 'Incomplete',
    accountable_person_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    accountable_person_name TEXT,
    acquisition_date TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 4. CORE SET COMPONENTS (Child pieces belonging to a Core Set)
CREATE TABLE IF NOT EXISTS core_set_components (
    id TEXT PRIMARY KEY, -- e.g., 'CS-0005-01'
    core_set_id TEXT NOT NULL REFERENCES core_sets(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    serial_number TEXT,
    condition TEXT CHECK(condition IN ('Serviceable', 'Under Repair', 'Defective')) NOT NULL DEFAULT 'Serviceable',
    status TEXT CHECK(status IN ('Available', 'In Repair', 'Borrowed')) NOT NULL DEFAULT 'Available',
    accountable_person_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    accountable_person_name TEXT,
    acquisition_date TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 5. LOANS & BORROWING TRANSACTIONS
CREATE TABLE IF NOT EXISTS loans (
    id TEXT PRIMARY KEY, -- e.g., 'L-0901'
    property_number TEXT NOT NULL,
    item_type TEXT CHECK(item_type IN ('inventory_item', 'core_set', 'component')) NOT NULL,
    item_name TEXT NOT NULL,
    borrower_name TEXT NOT NULL,
    borrower_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    borrower_contact TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    purpose TEXT NOT NULL,
    borrow_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT CHECK(status IN ('Active', 'Overdue', 'Returned')) NOT NULL DEFAULT 'Active',
    return_date TEXT,
    return_condition TEXT DEFAULT 'Good',
    notes TEXT,
    processed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 6. LOAN OVERDUE FOLLOW-UPS
CREATE TABLE IF NOT EXISTS loan_follow_ups (
    id TEXT PRIMARY KEY,
    loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    follow_up_method TEXT CHECK(follow_up_method IN ('Personal Notice', 'Email', 'SMS / Text', 'Phone Call')) NOT NULL,
    message TEXT NOT NULL,
    sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 7. INCIDENTS (Loss, damage, or defect reports)
CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY, -- e.g., 'INC-2024'
    property_number TEXT NOT NULL,
    equipment_description TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    condition TEXT CHECK(condition IN ('Broken', 'Defective', 'Under Repair', 'Lost')) NOT NULL DEFAULT 'Defective',
    incident_type TEXT CHECK(incident_type IN ('Physical Damage', 'Water Damage', 'Power Failure', 'Mechanical Failure', 'Loss / Missing', 'Other')) NOT NULL,
    location TEXT,
    status TEXT CHECK(status IN ('Repairable', 'For Replacement', 'Under Repair', 'Resolved')) NOT NULL DEFAULT 'Repairable',
    reported_by_name TEXT NOT NULL,
    reported_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    reported_date TEXT NOT NULL,
    resolved_date TEXT,
    resolution_notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 8. REPAIR RECORDS
CREATE TABLE IF NOT EXISTS repairs (
    id TEXT PRIMARY KEY, -- e.g., 'REP-0041'
    incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
    property_number TEXT NOT NULL,
    equipment_description TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    technician_name TEXT NOT NULL,
    priority TEXT CHECK(priority IN ('Urgent', 'Normal', 'Low')) NOT NULL DEFAULT 'Normal',
    status TEXT CHECK(status IN ('Pending Pickup', 'In Progress', 'Completed')) NOT NULL DEFAULT 'Pending Pickup',
    filed_date TEXT NOT NULL,
    estimated_return TEXT,
    completed_date TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 9. REPLACEMENT RECORDS
CREATE TABLE IF NOT EXISTS replacements (
    id TEXT PRIMARY KEY, -- e.g., 'RPL-0018'
    incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
    property_number TEXT NOT NULL,
    equipment_description TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    reason TEXT NOT NULL,
    status TEXT CHECK(status IN ('Waiting for Replacement', 'Completed')) NOT NULL DEFAULT 'Waiting for Replacement',
    requested_by_name TEXT NOT NULL,
    approved_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    filed_date TEXT NOT NULL,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 10. AUDIT LOGS (Row-level change history)
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY, -- e.g., 'AUD-8835'
    module TEXT CHECK(module IN ('Inventory', 'Loans', 'Incidents', 'Repairs', 'Replacements', 'Account')) NOT NULL,
    action TEXT NOT NULL,
    affected_item TEXT NOT NULL,
    property_number TEXT NOT NULL,
    status TEXT CHECK(status IN ('Success', 'Warning', 'Failure')) NOT NULL DEFAULT 'Success',
    details TEXT NOT NULL,
    before_state TEXT, -- Stored as formatted JSON string
    after_state TEXT,  -- Stored as formatted JSON string
    user_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 12. ID SEQUENCES (monotonic counters: generated ids are never reused, even after deletes)
CREATE TABLE IF NOT EXISTS id_sequences (
    name TEXT PRIMARY KEY, -- id prefix, e.g. 'PROP', 'INC', 'AUD'
    last_value INTEGER NOT NULL DEFAULT 0
);

-- 13. STOCK HOLDS (which incident / repair / replacement has taken how many units out of service)
-- Lets every status or quantity change release-then-hold, so stock buckets can never drift.
CREATE TABLE IF NOT EXISTS stock_holds (
    record_id TEXT PRIMARY KEY, -- id of the incident / repair / replacement holding the units
    item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    bucket TEXT CHECK(bucket IN ('repair', 'replace')) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    created_at TEXT DEFAULT (datetime('now'))
);

-- ─── INDEXES ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_inv_category ON inventory_items(category);
CREATE INDEX IF NOT EXISTS idx_inv_status ON inventory_items(status);
CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
CREATE INDEX IF NOT EXISTS idx_loans_due ON loans(due_date);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_repairs_status ON repairs(status);
CREATE INDEX IF NOT EXISTS idx_repairs_priority ON repairs(priority);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_core_comp ON core_set_components(core_set_id);
CREATE INDEX IF NOT EXISTS idx_holds_item ON stock_holds(item_id);
CREATE INDEX IF NOT EXISTS idx_loans_property ON loans(property_number);
CREATE INDEX IF NOT EXISTS idx_repairs_incident ON repairs(incident_id);
CREATE INDEX IF NOT EXISTS idx_replacements_incident ON replacements(incident_id);

-- ─── TRIGGERS ─────────────────────────────────────────────────────────────────

-- Auto update CoreSet completion status when child components change
CREATE TRIGGER IF NOT EXISTS trg_coreset_comp_insert
AFTER INSERT ON core_set_components
BEGIN
  UPDATE core_sets
  SET completion_status = CASE
    WHEN (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = NEW.core_set_id AND (condition != 'Serviceable' OR status != 'Available')) = 0
         AND (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = NEW.core_set_id) > 0
    THEN 'Complete'
    ELSE 'Incomplete'
  END
  WHERE id = NEW.core_set_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_coreset_comp_update
AFTER UPDATE ON core_set_components
BEGIN
  UPDATE core_sets
  SET completion_status = CASE
    WHEN (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = NEW.core_set_id AND (condition != 'Serviceable' OR status != 'Available')) = 0
         AND (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = NEW.core_set_id) > 0
    THEN 'Complete'
    ELSE 'Incomplete'
  END
  WHERE id = NEW.core_set_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_coreset_comp_delete
AFTER DELETE ON core_set_components
BEGIN
  UPDATE core_sets
  SET completion_status = CASE
    WHEN (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = OLD.core_set_id AND (condition != 'Serviceable' OR status != 'Available')) = 0
         AND (SELECT COUNT(*) FROM core_set_components WHERE core_set_id = OLD.core_set_id) > 0
    THEN 'Complete'
    ELSE 'Incomplete'
  END
  WHERE id = OLD.core_set_id;
END;

-- ─── UPLOADED SETS (PDF-defined kit types) ──────────────────────────────────────
-- These tables are ADDITIONS. Existing table definitions above must never be edited:
-- backups are checked against them, and changing one would make older backups unrestorable.

CREATE TABLE IF NOT EXISTS uploaded_sets (
    id TEXT PRIMARY KEY, -- e.g. 'SET-0001'
    name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    source_file_name TEXT NOT NULL,
    extraction_status TEXT CHECK(extraction_status IN ('draft', 'reviewed')) NOT NULL DEFAULT 'draft',
    notes TEXT NOT NULL DEFAULT '',
    uploaded_by_name TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- The parts list from the PDF, after the user has reviewed the extracted rows.
CREATE TABLE IF NOT EXISTS set_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    set_id TEXT NOT NULL REFERENCES uploaded_sets(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Accessory',
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    included INTEGER NOT NULL DEFAULT 1 CHECK (included IN (0, 1)),
    serial_number TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
);

-- The original PDF is kept in the database, so Backup & Restore includes it automatically.
CREATE TABLE IF NOT EXISTS set_documents (
    set_id TEXT PRIMARY KEY REFERENCES uploaded_sets(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/pdf',
    content BLOB NOT NULL,
    uploaded_at TEXT DEFAULT (datetime('now'))
);

-- A physical coreset belongs to one uploaded set. core_sets itself is unchanged, so all
-- existing loan / incident / stock logic keeps working with the same CS-#### identifiers.
CREATE TABLE IF NOT EXISTS set_coresets (
    set_id TEXT NOT NULL REFERENCES uploaded_sets(id) ON DELETE CASCADE,
    core_set_id TEXT NOT NULL UNIQUE REFERENCES core_sets(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_set_parts_set ON set_parts(set_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_set_coresets_set ON set_coresets(set_id);
