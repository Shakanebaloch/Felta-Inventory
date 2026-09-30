// server/audit.js
// Audit logger with JSON state serialization and ISO 8601 timestamps
import { getDb, nowIso } from './db.js';

const ALLOWED_MODULES = ['Inventory', 'Loans', 'Incidents', 'Repairs', 'Replacements'];

export function logAudit(
  module,
  action,
  affectedItem,
  propertyNumber,
  status = 'Success',
  details = '',
  beforeState = null,
  afterState = null,
  userName = 'Admin User'
) {
  try {
    const db = getDb();
    const id = `AUD-${Math.floor(1000 + Math.random() * 9000)}`;
    const safeModule = ALLOWED_MODULES.includes(module) ? module : 'Inventory';

    const beforeJson =
      beforeState === null || beforeState === undefined
        ? null
        : typeof beforeState === 'string'
        ? beforeState
        : JSON.stringify(beforeState);

    const afterJson =
      afterState === null || afterState === undefined
        ? null
        : typeof afterState === 'string'
        ? afterState
        : JSON.stringify(afterState);

    const stmt = db.prepare(`
      INSERT INTO audit_logs (
        id, module, action, affected_item, property_number,
        status, details, before_state, after_state, user_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      safeModule,
      action,
      affectedItem || '-',
      propertyNumber || '-',
      status,
      details,
      beforeJson,
      afterJson,
      userName,
      nowIso()
    );

    return id;
  } catch (err) {
    console.error('Failed to record audit log:', err);
    return null;
  }
}
