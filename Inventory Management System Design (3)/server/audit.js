// server/audit.js
// Audit logger with JSON state serialization and ISO 8601 timestamps.
//
// logAudit THROWS if the entry cannot be written. Call it inside the same transaction as the
// change it describes, so a change is never saved without its audit entry (or vice versa).
import { getDb, nowIso } from './db.js';
import { generateId } from './ids.js';

const ALLOWED_MODULES = ['Inventory', 'Loans', 'Incidents', 'Repairs', 'Replacements', 'Account'];

const toJson = (value) =>
  value === null || value === undefined ? null : typeof value === 'string' ? value : JSON.stringify(value);

export function logAudit(
  module,
  action,
  affectedItem,
  propertyNumber,
  status = 'Success',
  details = '',
  beforeState = null,
  afterState = null,
  userName = 'System'
) {
  if (!ALLOWED_MODULES.includes(module)) {
    throw new Error(`Unknown audit module: ${module}`);
  }

  const db = getDb();
  const id = generateId('AUD', 'audit_logs', 5);

  db.prepare(`
    INSERT INTO audit_logs (
      id, module, action, affected_item, property_number,
      status, details, before_state, after_state, user_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    module,
    action,
    affectedItem || '-',
    propertyNumber || '-',
    status,
    details,
    toJson(beforeState),
    toJson(afterState),
    userName,
    nowIso()
  );

  return id;
}
