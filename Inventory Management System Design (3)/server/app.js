// server/app.js
// Production API dispatcher and router for Felta Inventory Management System
import { getDb, transaction, nowIso, today, daysFromToday, localDate } from './db.js';
import {
  hashPassword,
  comparePassword,
  signToken,
  requireAuth,
  DEFAULT_PASSWORD,
} from './auth.js';
import { logAudit } from './audit.js';
import { generateId, idExists, nextSequence } from './ids.js';
import { HttpError, describeDbError } from './errors.js';
import { handleBackupRequest } from './backup-routes.js';
import { handleSetRequest } from './set-routes.js';
import { listBackups } from './backup.js';
import {
  stockStatus,
  resolveAsset,
  requireAsset,
  requireQuantityFor,
  activeLoansFor,
  lendUnits,
  receiveUnits,
  syncStockHold,
  incidentHold,
  repairHold,
  replacementHold,
} from './stock.js';
import {
  loginSchema,
  changePasswordSchema,
  inventoryItemSchema,
  coreSetSchema,
  coreSetComponentSchema,
  loanSchema,
  loanReturnSchema,
  loanFollowUpSchema,
  incidentSchema,
  incidentResolveSchema,
  repairSchema,
  replacementSchema,
} from './schemas.js';

// The biggest request body we accept. Real requests are a few KB; this stops a runaway upload.
const MAX_BODY_BYTES = 1024 * 1024;

// Helper to parse JSON body from incoming Node HTTP request
export async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true; // keep draining (so the reply can be delivered) but stop storing
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, 'The request is too large.'));
      // Join the raw bytes before decoding, so a multi-byte character split across two chunks stays intact
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

// Helper to send JSON responses.
// There are deliberately NO CORS headers: the app and its API are served from the same address, so the
// browser never needs them, and without them other websites can't talk to this server on the user's behalf.
export function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

// ─── Login throttling ───────────────────────────────────────────────────────────
// After too many wrong passwords in a row, sign-in pauses for a few minutes. Wrong guesses already cost
// ~100 ms each (scrypt), so this mainly stops someone grinding through passwords if the app is ever shared.
const LOGIN_MAX_FAILURES = Number(process.env.FELTA_LOGIN_MAX_FAILURES) || 10;
const LOGIN_LOCK_MS = Number(process.env.FELTA_LOGIN_LOCK_MS) || 5 * 60 * 1000;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const loginThrottle = { failures: 0, lastFailureAt: 0, lockedUntil: 0 };

function loginLockRemainingMs() {
  return Math.max(0, loginThrottle.lockedUntil - Date.now());
}

function recordLoginFailure() {
  const now = Date.now();
  if (now - loginThrottle.lastFailureAt > LOGIN_FAILURE_WINDOW_MS) loginThrottle.failures = 0;
  loginThrottle.lastFailureAt = now;
  loginThrottle.failures += 1;
  if (loginThrottle.failures >= LOGIN_MAX_FAILURES) {
    loginThrottle.lockedUntil = now + LOGIN_LOCK_MS;
    loginThrottle.failures = 0;
  }
}

function recordLoginSuccess() {
  loginThrottle.failures = 0;
  loginThrottle.lockedUntil = 0;
}

// Send standard validation error response
function sendValidationError(res, error) {
  const issues = error.issues || [{ message: error.message }];
  return sendJson(res, 400, {
    error: 'Validation Error',
    details: issues.map((i) => ({
      field: i.path ? i.path.join('.') : 'root',
      message: i.message,
    })),
  });
}

// ─── Validation & shared route helpers ──────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Validate a YYYY-MM-DD date and return it, or fail with a 400. */
function requireIsoDate(value, label) {
  const text = String(value ?? '');
  const valid = ISO_DATE.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));
  if (!valid) throw new HttpError(400, `${label} must be a valid date (YYYY-MM-DD).`);
  return text;
}

/** Parse data against a schema; on failure throw a 400 that lists every problem. */
function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues || [{ message: result.error.message }];
    throw new HttpError(
      400,
      'Validation Error',
      issues.map((i) => ({ field: i.path ? i.path.join('.') : 'root', message: i.message }))
    );
  }
  return result.data;
}

/** Accept both API field names and the frontend's short aliases for a core-set component. */
function normalizeComponent(c) {
  return {
    id: c.id ? String(c.id).trim() : undefined,
    name: String(c.name || '').trim(),
    category: c.category || '',
    serial_number: c.serial_number ?? c.serial ?? '',
    condition: c.condition || 'Serviceable',
    status: c.status || 'Available',
    accountable_person_name: c.accountable_person_name ?? c.personAccountable ?? '',
    acquisition_date: c.acquisition_date || c.acquisitionDate || undefined,
    notes: c.notes || '',
  };
}

/**
 * Next free component id for a set, e.g. CS-0003-04. Uses a per-set counter so a deleted
 * component's id is never handed out again, and never collides with an existing id.
 */
function allocComponentId(db, setId, taken) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const candidate = `${setId}-${String(nextSequence(setId)).padStart(2, '0')}`;
    if (!taken.has(candidate) && !resolveAsset(db, candidate)) return candidate;
  }
  throw new Error(`Could not allocate a component id for ${setId}`);
}

function insertComponent(db, setId, compId, c, fallbackPerson, fallbackAcquired, now) {
  db.prepare(`
    INSERT INTO core_set_components (
      id, core_set_id, name, category, serial_number, condition, status,
      accountable_person_name, acquisition_date, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    compId, setId, c.name, c.category, c.serial_number || '', c.condition || 'Serviceable', c.status || 'Available',
    c.accountable_person_name || fallbackPerson || '', c.acquisition_date || fallbackAcquired || null, c.notes || '', now, now
  );
}

function updateComponent(db, compId, c, fallbackPerson, fallbackAcquired, now) {
  db.prepare(`
    UPDATE core_set_components SET
      name = ?, category = ?, serial_number = ?, condition = ?, status = ?,
      accountable_person_name = ?, acquisition_date = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(
    c.name, c.category, c.serial_number || '', c.condition || 'Serviceable', c.status || 'Available',
    c.accountable_person_name || fallbackPerson || '', c.acquisition_date || fallbackAcquired || null, c.notes || '', now, compId
  );
}

/** Undo what a loan did to stock (used by returns and by deleting a loan that is still out). */
function releaseLoanStock(db, loan, now) {
  const asset = resolveAsset(db, loan.property_number);
  if (!asset) return;
  if (asset.type === 'inventory_item') {
    receiveUnits(db, asset.id, loan.quantity, now);
  } else if (asset.type === 'core_set') {
    db.prepare(`UPDATE core_sets SET status = 'Available', updated_at = ? WHERE id = ?`).run(now, asset.id);
  } else {
    db.prepare(`UPDATE core_set_components SET status = 'Available', updated_at = ? WHERE id = ? AND status = 'Borrowed'`).run(now, asset.id);
  }
}

/**
 * A repair or replacement is either tied to an incident (then it takes that incident's item and
 * quantity) or stands alone (then it needs a valid property number of its own).
 */
function resolveWorkTarget(db, body) {
  const incidentId = body.incident_id || body.incidentId || null;
  if (!incidentId) {
    return { incident: null, asset: requireAsset(db, body.property_number || body.prop) };
  }

  const incident = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(incidentId);
  if (!incident) throw new HttpError(400, `Unknown incident "${incidentId}".`);
  if (incident.status === 'Resolved') throw new HttpError(409, `Incident ${incident.id} is already resolved.`);

  const given = String(body.property_number || body.prop || '').trim();
  if (given && given !== incident.property_number) {
    throw new HttpError(400, `This record is for incident ${incident.id}, which is about ${incident.property_number}, not ${given}.`);
  }
  linkedQuantity(incident, body, incident.quantity);
  return { incident, asset: resolveAsset(db, incident.property_number) };
}

/** Quantity for a repair/replacement: a linked record must match its incident; otherwise use the request. */
function linkedQuantity(incident, body, fallbackQuantity) {
  const asked = body.quantity ?? body.qty;
  const given = asked === undefined || asked === null || asked === '' ? undefined : Number(asked);
  if (incident) {
    if (given !== undefined && given !== incident.quantity) {
      throw new HttpError(400, `Quantity must match the linked incident (${incident.quantity}).`);
    }
    return incident.quantity;
  }
  return given ?? Number(fallbackQuantity);
}

function openLinkedWork(db, incidentId) {
  const repairs = db.prepare(`SELECT COUNT(*) AS n FROM repairs WHERE incident_id = ? AND status != 'Completed'`).get(incidentId).n;
  const replacements = db.prepare(`SELECT COUNT(*) AS n FROM replacements WHERE incident_id = ? AND status != 'Completed'`).get(incidentId).n;
  return repairs + replacements;
}

/**
 * A repair/replacement tied to an incident drives that incident's status:
 *   • opening one moves the incident to "Under Repair" / "For Replacement" (reopening it if it was resolved)
 *   • completing the last open one resolves the incident, which returns its units to service
 */
function cascadeToIncident(db, incidentId, kind, recordId, recordStatus, now, userName) {
  const incident = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(incidentId);
  if (!incident) return;

  let next = null;
  if (recordStatus !== 'Completed') {
    const target = kind === 'repair' ? 'Under Repair' : 'For Replacement';
    if (incident.status !== target) next = { status: target, resolved_date: null, resolution_notes: null };
  } else if (incident.status !== 'Resolved' && openLinkedWork(db, incidentId) === 0) {
    next = { status: 'Resolved', resolved_date: today(), resolution_notes: `Completed via ${recordId}.` };
  }
  if (!next) return;

  db.prepare(`UPDATE incidents SET status = ?, resolved_date = ?, resolution_notes = ?, updated_at = ? WHERE id = ?`).run(
    next.status, next.resolved_date, next.resolution_notes, now, incidentId
  );
  syncStockHold(db, incidentId, incidentHold(resolveAsset(db, incident.property_number), { ...incident, status: next.status }), now);

  logAudit(
    'Incidents',
    `Status updated by linked ${kind}`,
    incident.equipment_description,
    incident.property_number,
    'Success',
    `Incident ${incidentId} is now "${next.status}" because ${kind} ${recordId} is "${recordStatus}".`,
    { status: incident.status },
    { status: next.status },
    userName
  );
}

// Main API request handler
export async function handleApiRequest(req, res) {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname.replace(/^\/api/, '');
  const method = req.method.toUpperCase();
  const db = getDb();
  const query = Object.fromEntries(parsedUrl.searchParams.entries());

  // Cross-origin preflight requests get an empty answer with no CORS headers, so browsers refuse them
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  // Central auth gate: every endpoint except login (and the harmless health check) requires a valid session token.
  // Doing this once here means a new route can never be left open by accident.
  const isPublicRoute =
    (pathname === '/auth/login' && method === 'POST') || (pathname === '/health' && method === 'GET');
  const authUser = isPublicRoute ? null : requireAuth(req, res);
  if (!isPublicRoute && !authUser) return; // requireAuth already sent the 401
  const currentUserName = authUser ? authUser.full_name : 'System';
  const currentUserId = authUser ? authUser.id : null;

  try {
    // GET /api/health — lets the launcher tell "Felta is already running" apart from "something else owns this port"
    if (pathname === '/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, app: 'felta-inventory' });
    }

    // Backup & restore (see server/backup-routes.js)
    if (pathname === '/backups' || pathname.startsWith('/backups/')) {
      await handleBackupRequest({ req, res, pathname, method, userName: currentUserName, sendJson, parseBody });
      return;
    }

    // PDF-defined sets, their parts and coresets (see server/set-routes.js)
    if (await handleSetRequest({ req, res, pathname, method, query, userName: currentUserName })) {
      return;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 1. AUTHENTICATION (single account)
    // ═══════════════════════════════════════════════════════════════════════════

    // POST /api/auth/login
    if (pathname === '/auth/login' && method === 'POST') {
      const lockedFor = loginLockRemainingMs();
      if (lockedFor > 0) {
        const minutes = Math.ceil(lockedFor / 60000);
        return sendJson(res, 429, { error: `Too many failed sign-in attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.` });
      }

      const body = await parseBody(req);
      const val = loginSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(val.data.email);
      if (!user) {
        recordLoginFailure();
        logAudit('Account', 'Failed login', val.data.email, '-', 'Failure', 'Login attempt for an unknown email.', null, null, 'Unknown');
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }

      if (!user.is_active) {
        return sendJson(res, 403, { error: 'Account is deactivated.' });
      }

      const match = comparePassword(val.data.password, user.password_hash);
      if (!match) {
        recordLoginFailure();
        logAudit('Account', 'Failed login', user.email, user.id, 'Failure', 'Incorrect password.', null, null, user.full_name);
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }

      recordLoginSuccess();
      const token = signToken(user);
      const userRes = {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        contact_number: user.contact_number,
      };

      logAudit('Account', 'Logged in', user.email, user.id, 'Success', `${user.email} logged in.`, null, null, user.full_name);
      return sendJson(res, 200, {
        success: true,
        token,
        user: userRes,
        using_default_password: comparePassword(DEFAULT_PASSWORD, user.password_hash),
      });
    }

    // GET /api/auth/me  (session check + default-password flag)
    if (pathname === '/auth/me' && method === 'GET') {
      const dbUser = db.prepare(`SELECT id, full_name, email, contact_number, is_active, password_hash, created_at FROM users WHERE id = ?`).get(authUser.id);
      if (!dbUser || !dbUser.is_active) {
        return sendJson(res, 401, { error: 'User session is invalid or user deactivated' });
      }
      const { password_hash, ...publicUser } = dbUser;
      return sendJson(res, 200, {
        user: publicUser,
        using_default_password: comparePassword(DEFAULT_PASSWORD, password_hash),
      });
    }

    // PUT /api/auth/password  (always acts on the logged-in account, never a client-supplied id)
    if (pathname === '/auth/password' && method === 'PUT') {
      const body = await parseBody(req);
      const val = changePasswordSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(authUser.id);
      if (!user || !user.is_active) {
        return sendJson(res, 401, { error: 'User session is invalid or user deactivated' });
      }

      // NOTE: wrong current password is a 400, not a 401, so the client does not treat it as an expired session.
      if (!comparePassword(val.data.current_password, user.password_hash)) {
        logAudit('Account', 'Password change failed', user.email, user.id, 'Failure', 'Incorrect current password was supplied.', null, null, user.full_name);
        return sendJson(res, 400, { error: 'Current password is incorrect' });
      }
      if (val.data.new_password === val.data.current_password) {
        return sendJson(res, 400, { error: 'New password must be different from the current password' });
      }

      db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
        hashPassword(val.data.new_password),
        nowIso(),
        user.id
      );
      logAudit('Account', 'Changed password', user.email, user.id, 'Success', 'Account password was changed.', null, null, user.full_name);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 2. DASHBOARD ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/dashboard/summary' && method === 'GET') {
      const totalIncidents = db.prepare(`SELECT COUNT(*) as count FROM incidents`).get().count;
      const brokenCount = db.prepare(`SELECT COALESCE(SUM(quantity), 0) as count FROM incidents WHERE condition = 'Broken' AND status != 'Resolved'`).get().count;
      const defectiveCount = db.prepare(`SELECT COALESCE(SUM(quantity), 0) as count FROM incidents WHERE condition = 'Defective' AND status != 'Resolved'`).get().count;
      const surrenderedCount = db.prepare(`SELECT COALESCE(SUM(quantity), 0) as count FROM replacements WHERE status != 'Completed'`).get().count;

      // Workflow counts for the redesigned dashboard (sets → coresets → borrowing).
      const setCount = db.prepare(`SELECT COUNT(*) AS count FROM uploaded_sets`).get().count;
      const coresetCount = db.prepare(`SELECT COUNT(*) AS count FROM set_coresets`).get().count;
      const partCount = db.prepare(`SELECT COUNT(*) AS count FROM set_parts WHERE included = 1`).get().count;
      const borrowedCount = db.prepare(`SELECT COUNT(*) AS count FROM loans WHERE status != 'Returned'`).get().count;
      const returnedCount = db.prepare(`SELECT COUNT(*) AS count FROM loans WHERE status = 'Returned'`).get().count;
      const openIncidentCount = db.prepare(`SELECT COUNT(*) AS count FROM incidents WHERE status != 'Resolved'`).get().count;

      // Real month-over-month figures (calendar months, local time)
      const previousMonth = new Date();
      previousMonth.setDate(1);
      previousMonth.setMonth(previousMonth.getMonth() - 1);
      const filedIn = (month) => db.prepare(`SELECT COUNT(*) AS count FROM incidents WHERE reported_date LIKE ?`).get(`${month}-%`).count;
      const thisMonth = filedIn(today().slice(0, 7));
      const lastMonth = filedIn(localDate(previousMonth).slice(0, 7));

      return sendJson(res, 200, {
        totalIncidents: String(totalIncidents),
        totalIncidentsChange: `${thisMonth} this month · ${lastMonth} last month`,
        brokenItems: String(brokenCount),
        brokenItemsDesc: 'Requires immediate action',
        defectiveItems: String(defectiveCount),
        defectiveItemsDesc: 'Needs assessment',
        surrenderedItems: String(surrenderedCount),
        surrenderedItemsDesc: 'Pending replacement',
        sets: setCount,
        coresets: coresetCount,
        parts: partCount,
        borrowed: borrowedCount,
        returned: returnedCount,
        openIncidents: openIncidentCount,
      });
    }

    if (pathname === '/dashboard/queues' && method === 'GET') {
      const repairCount = db.prepare(`SELECT COUNT(*) as count FROM repairs WHERE status != 'Completed'`).get().count;
      const replaceCount = db.prepare(`SELECT COUNT(*) as count FROM replacements WHERE status != 'Completed'`).get().count;
      const criticalCount = db.prepare(`SELECT COUNT(*) as count FROM repairs WHERE priority = 'Urgent' AND status != 'Completed'`).get().count;

      return sendJson(res, 200, {
        repairRequired: repairCount,
        replacementRequired: replaceCount,
        criticalPriority: criticalCount,
      });
    }

    // Incidents reported and repairs filed on each of the last 7 days (today last)
    if (pathname === '/dashboard/trends' && method === 'GET') {
      const countOn = (table, column, date) =>
        db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${column} = ?`).get(date).count;

      const days = [];
      for (let back = 6; back >= 0; back--) {
        const date = daysFromToday(-back);
        const [y, m, d] = date.split('-').map(Number);
        days.push({
          name: new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' }),
          date,
          incidents: countOn('incidents', 'reported_date', date),
          repairs: countOn('repairs', 'filed_date', date),
        });
      }
      return sendJson(res, 200, days);
    }

    if (pathname === '/dashboard/recent-activity' && method === 'GET') {
      const logs = db.prepare(`SELECT id, action, affected_item as item, user_name as user, created_at as time FROM audit_logs ORDER BY created_at DESC, rowid DESC LIMIT 5`).all();
      return sendJson(res, 200, logs);
    }

    // Things that need attention, for the notification bell (computed live; nothing is stored)
    if (pathname === '/alerts' && method === 'GET') {
      const alerts = [];
      const todayDate = today();

      const overdue = db.prepare(`
        SELECT id, item_name, borrower_name, due_date FROM loans
        WHERE status != 'Returned' AND due_date < ? ORDER BY due_date ASC, rowid ASC
      `).all(todayDate);
      const dayNumber = (iso) => Math.floor(Date.UTC(...iso.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) / 86400000);
      for (const loan of overdue.slice(0, 10)) {
        const late = dayNumber(todayDate) - dayNumber(loan.due_date);
        alerts.push({
          id: `overdue-${loan.id}`,
          type: 'overdue',
          severity: 'high',
          title: `Overdue: ${loan.item_name}`,
          message: `${loan.borrower_name} · was due ${loan.due_date} (${late} day${late === 1 ? '' : 's'} late)`,
          link: '/loans',
        });
      }
      if (overdue.length > 10) {
        alerts.push({ id: 'overdue-more', type: 'overdue', severity: 'high', title: `${overdue.length - 10} more overdue loans`, message: 'See Borrowing & Returns for the full list.', link: '/loans' });
      }

      const urgentRepairs = db.prepare(`SELECT COUNT(*) AS count FROM repairs WHERE priority = 'Urgent' AND status != 'Completed'`).get().count;
      if (urgentRepairs > 0) {
        alerts.push({ id: 'urgent-repairs', type: 'urgent_repair', severity: 'high', title: `${urgentRepairs} urgent repair${urgentRepairs === 1 ? '' : 's'} open`, message: 'Marked Urgent and not yet completed.', link: '/incidents' });
      }

      const stockAlert = (status, id, severity, label) => {
        const rows = db.prepare(`SELECT id, description FROM inventory_items WHERE status = ? ORDER BY description ASC`).all(status);
        if (rows.length === 0) return;
        const names = rows.slice(0, 3).map((r) => r.description).join(', ');
        alerts.push({
          id,
          type: id,
          severity,
          title: `${rows.length} item${rows.length === 1 ? '' : 's'} ${label}`,
          message: rows.length > 3 ? `${names} and ${rows.length - 3} more` : names,
          link: '/inventory',
        });
      };
      stockAlert('Out of Stock', 'out_of_stock', 'high', 'out of stock');
      stockAlert('Low Stock', 'low_stock', 'medium', 'low on stock');

      // Backups: only worth mentioning once there is something to lose
      const holdings = db.prepare(`
        SELECT (SELECT COUNT(*) FROM inventory_items) + (SELECT COUNT(*) FROM core_sets) + (SELECT COUNT(*) FROM loans) AS n
      `).get().n;
      if (holdings > 0) {
        const newest = listBackups()[0];
        const lastChange = db.prepare('SELECT MAX(created_at) AS last FROM audit_logs').get().last;
        const dayMs = 86400000;
        if (!newest) {
          alerts.push({ id: 'backup-none', type: 'backup', severity: 'medium', title: 'No backup yet', message: 'Your data has never been backed up. Open Backup & Restore.', link: '/backups' });
        } else if (lastChange && new Date(lastChange) - new Date(newest.created_at) > 7 * dayMs) {
          alerts.push({ id: 'backup-stale', type: 'backup', severity: 'medium', title: 'Backups are out of date', message: 'Changes made over the last week are not in any backup. Open Backup & Restore.', link: '/backups' });
        }
        // The automatic backups sit on this same computer, so also nudge towards keeping a copy somewhere else —
        // but not on day one: only once the system has been in use for a few days
        const firstActivity = db.prepare('SELECT MIN(created_at) AS first FROM audit_logs').get().first;
        const inUseForDays = firstActivity ? (Date.now() - new Date(firstActivity)) / dayMs : 0;
        const copiedAway = db.prepare(`SELECT MAX(created_at) AS last FROM audit_logs WHERE action IN ('Backup downloaded', 'Backup folder opened')`).get().last;
        if (inUseForDays >= 3 && (!copiedAway || Date.now() - new Date(copiedAway) > 30 * dayMs)) {
          alerts.push({ id: 'backup-offsite', type: 'backup', severity: 'medium', title: 'Keep a copy somewhere else', message: 'Backups kept on this computer will not survive if it fails. Download one to a USB drive or another computer.', link: '/backups' });
        }
      }

      return sendJson(res, 200, { count: alerts.length, alerts });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 3. INVENTORY ITEMS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/inventory' && method === 'GET') {
      let sql = `SELECT * FROM inventory_items WHERE 1=1`;
      const params = [];

      if (query.category) {
        sql += ` AND category = ?`;
        params.push(query.category);
      }
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (description LIKE ? OR id LIKE ? OR brand LIKE ? OR location LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s);
      }
      sql += ` ORDER BY id ASC`;

      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        category: r.category,
        desc: r.description,
        brand: r.brand,
        serial: r.serial_number || '',
        kit: r.kit_reference || '-',
        total: r.total_quantity,
        serviceable: r.serviceable_quantity,
        repair: r.repair_quantity,
        replace: r.replace_quantity,
        loc: r.location,
        status: r.status,
        personAccountable: r.accountable_person_name || '',
        accountable_person_id: r.accountable_person_id,
        acquisitionDate: r.acquisition_date || '',
        notes: r.notes || '',
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/inventory' && method === 'POST') {
      const rawBody = await parseBody(req);

      // Normalize frontend field aliases. Status is always derived from the serviceable count.
      const d = validate(inventoryItemSchema, {
        id: rawBody.id ? String(rawBody.id).trim() : undefined,
        category: rawBody.category,
        description: rawBody.description || rawBody.desc,
        brand: rawBody.brand,
        serial_number: rawBody.serial_number || rawBody.serial || '',
        kit_reference: rawBody.kit_reference || rawBody.kit || '-',
        total_quantity: Number(rawBody.total_quantity ?? rawBody.total ?? 0),
        serviceable_quantity: Number(rawBody.serviceable_quantity ?? rawBody.serviceable ?? 0),
        repair_quantity: Number(rawBody.repair_quantity ?? rawBody.repair ?? 0),
        replace_quantity: Number(rawBody.replace_quantity ?? rawBody.replace ?? 0),
        location: rawBody.location || rawBody.loc || '',
        accountable_person_id: rawBody.accountable_person_id || null,
        accountable_person_name: rawBody.accountable_person_name || rawBody.personAccountable || '',
        acquisition_date: rawBody.acquisition_date || rawBody.acquisitionDate || today(),
        notes: rawBody.notes || '',
      });

      const item = transaction((trx) => {
        const id = d.id || generateId('PROP', 'inventory_items');
        if (d.id && resolveAsset(trx, id)) {
          throw new HttpError(409, `Property number ${id} already exists.`);
        }
        const status = stockStatus(d.serviceable_quantity);
        const now = nowIso();

        trx.prepare(`
          INSERT INTO inventory_items (
            id, category, description, brand, serial_number, kit_reference,
            total_quantity, serviceable_quantity, repair_quantity, replace_quantity,
            location, status, accountable_person_id, accountable_person_name,
            acquisition_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, d.category, d.description, d.brand, d.serial_number, d.kit_reference,
          d.total_quantity, d.serviceable_quantity, d.repair_quantity, d.replace_quantity,
          d.location, status, d.accountable_person_id, d.accountable_person_name,
          d.acquisition_date, d.notes, now, now
        );

        const created = { ...d, id, status };
        logAudit('Inventory', 'Added new item', d.description, id, 'Success', `Item ${id} created in inventory.`, null, created, currentUserName);
        return created;
      });
      return sendJson(res, 201, { success: true, id: item.id, item });
    }

    const invItemMatch = pathname.match(/^\/inventory\/([^\/]+)$/);
    if (invItemMatch && method === 'GET') {
      const id = decodeURIComponent(invItemMatch[1]);
      const r = db.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Inventory item not found' });
      return sendJson(res, 200, r);
    }

    if (invItemMatch && method === 'PUT') {
      const id = decodeURIComponent(invItemMatch[1]);
      const rawBody = await parseBody(req);
      const before = db.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Inventory item not found' });

      // Merge the edit over the stored record, then validate the complete result
      const d = validate(inventoryItemSchema, {
        category: rawBody.category || before.category,
        description: rawBody.description || rawBody.desc || before.description,
        brand: rawBody.brand || before.brand,
        serial_number: rawBody.serial_number ?? rawBody.serial ?? before.serial_number ?? '',
        kit_reference: rawBody.kit_reference ?? rawBody.kit ?? before.kit_reference ?? '-',
        total_quantity: Number(rawBody.total_quantity ?? rawBody.total ?? before.total_quantity),
        serviceable_quantity: Number(rawBody.serviceable_quantity ?? rawBody.serviceable ?? before.serviceable_quantity),
        repair_quantity: Number(rawBody.repair_quantity ?? rawBody.repair ?? before.repair_quantity),
        replace_quantity: Number(rawBody.replace_quantity ?? rawBody.replace ?? before.replace_quantity),
        location: rawBody.location || rawBody.loc || before.location,
        accountable_person_id: before.accountable_person_id,
        accountable_person_name: rawBody.accountable_person_name ?? rawBody.personAccountable ?? before.accountable_person_name ?? '',
        acquisition_date: rawBody.acquisition_date ?? rawBody.acquisitionDate ?? before.acquisition_date ?? today(),
        notes: rawBody.notes ?? before.notes ?? '',
      });

      const after = transaction((trx) => {
        trx.prepare(`
          UPDATE inventory_items SET
            category = ?, description = ?, brand = ?, serial_number = ?, kit_reference = ?,
            total_quantity = ?, serviceable_quantity = ?, repair_quantity = ?, replace_quantity = ?,
            location = ?, status = ?, accountable_person_name = ?, acquisition_date = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(
          d.category, d.description, d.brand, d.serial_number, d.kit_reference,
          d.total_quantity, d.serviceable_quantity, d.repair_quantity, d.replace_quantity,
          d.location, stockStatus(d.serviceable_quantity), d.accountable_person_name, d.acquisition_date, d.notes,
          nowIso(), id
        );
        const updated = trx.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
        logAudit('Inventory', 'Updated inventory item', d.description, id, 'Success', `Item ${id} updated.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, item: after });
    }

    if (invItemMatch && method === 'DELETE') {
      const id = decodeURIComponent(invItemMatch[1]);
      const before = db.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Inventory item not found' });

      transaction((trx) => {
        const loans = activeLoansFor(trx, id);
        if (loans.length > 0) {
          throw new HttpError(409, `Cannot delete ${id}: it has ${loans.length} active loan(s) (${loans.map((l) => l.id).join(', ')}). Process the return first.`);
        }
        trx.prepare(`DELETE FROM inventory_items WHERE id = ?`).run(id);
        logAudit('Inventory', 'Deleted inventory item', before.description, id, 'Warning', `Item ${id} removed from inventory.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 4. CORE SETS & COMPONENTS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/core-sets' && method === 'GET') {
      let setSql = `SELECT * FROM core_sets WHERE 1=1`;
      const setParams = [];
      if (query.status) {
        setSql += ` AND status = ?`;
        setParams.push(query.status);
      }
      if (query.completion || query.completion_status) {
        setSql += ` AND completion_status = ?`;
        setParams.push(query.completion || query.completion_status);
      }
      if (query.search) {
        setSql += ` AND (id LIKE ? OR description LIKE ? OR brand LIKE ? OR location LIKE ?)`;
        const s = `%${query.search}%`;
        setParams.push(s, s, s, s);
      }
      setSql += ` ORDER BY id ASC`;
      const sets = db.prepare(setSql).all(...setParams);
      const comps = db.prepare(`SELECT * FROM core_set_components ORDER BY id ASC`).all();

      const mapped = sets.map((cs) => {
        const setComps = comps
          .filter((c) => c.core_set_id === cs.id)
          .map((c) => ({
            id: c.id,
            core_set_id: c.core_set_id,
            name: c.name,
            category: c.category,
            serial: c.serial_number || '',
            condition: c.condition,
            status: c.status,
            personAccountable: c.accountable_person_name || '',
            acquisitionDate: c.acquisition_date || '',
            notes: c.notes || '',
          }));

        return {
          id: cs.id,
          category: cs.category,
          desc: cs.description,
          brand: cs.brand,
          loc: cs.location,
          status: cs.status,
          completionStatus: cs.completion_status,
          personAccountable: cs.accountable_person_name || '',
          acquisitionDate: cs.acquisition_date || '',
          notes: cs.notes || '',
          components: setComps,
        };
      });

      return sendJson(res, 200, mapped);
    }

    if (pathname === '/core-sets' && method === 'POST') {
      const rawBody = await parseBody(req);

      const cs = validate(coreSetSchema, {
        id: rawBody.id ? String(rawBody.id).trim() : undefined,
        category: rawBody.category || 'Robotics Kit',
        description: rawBody.description || rawBody.desc || '',
        brand: rawBody.brand || '',
        location: rawBody.location || rawBody.loc || '',
        status: rawBody.status || 'Available',
        completion_status: rawBody.completion_status || rawBody.completionStatus || 'Incomplete',
        accountable_person_id: rawBody.accountable_person_id || null,
        accountable_person_name: rawBody.accountable_person_name || rawBody.personAccountable || '',
        acquisition_date: rawBody.acquisition_date || rawBody.acquisitionDate || today(),
        notes: rawBody.notes || '',
        components: (Array.isArray(rawBody.components) ? rawBody.components : [])
          .filter((c) => c && String(c.name || '').trim())
          .map(normalizeComponent),
      });

      const newId = transaction((trx) => {
        const id = cs.id || generateId('CS', 'core_sets');
        if (cs.id && resolveAsset(trx, id)) {
          throw new HttpError(409, `Property number ${id} already exists.`);
        }
        const now = nowIso();

        trx.prepare(`
          INSERT INTO core_sets (
            id, category, description, brand, location, status, completion_status,
            accountable_person_id, accountable_person_name, acquisition_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, cs.category, cs.description, cs.brand, cs.location, cs.status, cs.completion_status,
          cs.accountable_person_id, cs.accountable_person_name, cs.acquisition_date, cs.notes, now, now
        );

        const taken = new Set(cs.components.map((c) => c.id).filter(Boolean));
        for (const c of cs.components) {
          const compId = c.id || allocComponentId(trx, id, taken);
          taken.add(compId);
          if (c.id && resolveAsset(trx, compId)) {
            throw new HttpError(409, `Component ${compId} already exists.`);
          }
          insertComponent(trx, id, compId, c, cs.accountable_person_name, cs.acquisition_date, now);
        }

        logAudit('Inventory', 'Added new Core Set', cs.description, id, 'Success', `Core Set ${id} created with ${cs.components.length} components.`, null, { ...cs, id }, currentUserName);
        return id;
      });
      return sendJson(res, 201, { success: true, id: newId });
    }

    const coreSetMatch = pathname.match(/^\/core-sets\/([^\/]+)$/);
    if (coreSetMatch && method === 'GET') {
      const id = decodeURIComponent(coreSetMatch[1]);
      const cs = db.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
      if (!cs) return sendJson(res, 404, { error: 'Core set not found' });
      const components = db.prepare(`SELECT * FROM core_set_components WHERE core_set_id = ?`).all(id);
      return sendJson(res, 200, { ...cs, components });
    }

    if (coreSetMatch && method === 'PUT') {
      const id = decodeURIComponent(coreSetMatch[1]);
      const rawBody = await parseBody(req);
      const before = db.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Core set not found' });

      const header = validate(coreSetSchema, {
        category: rawBody.category || before.category,
        description: rawBody.description || rawBody.desc || before.description,
        brand: rawBody.brand || before.brand,
        location: rawBody.location || rawBody.loc || before.location,
        status: rawBody.status || before.status,
        completion_status: rawBody.completion_status || rawBody.completionStatus || before.completion_status,
        accountable_person_name: rawBody.accountable_person_name ?? rawBody.personAccountable ?? before.accountable_person_name ?? '',
        acquisition_date: rawBody.acquisition_date ?? rawBody.acquisitionDate ?? before.acquisition_date ?? today(),
        notes: rawBody.notes ?? before.notes ?? '',
      });

      const after = transaction((trx) => {
        const now = nowIso();

        trx.prepare(`
          UPDATE core_sets SET
            category = ?, description = ?, brand = ?, location = ?, status = ?, completion_status = ?,
            accountable_person_name = ?, acquisition_date = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(
          header.category, header.description, header.brand, header.location, header.status, header.completion_status,
          header.accountable_person_name, header.acquisition_date, header.notes, now, id
        );

        if (Array.isArray(rawBody.components)) {
          const incoming = rawBody.components
            .filter((c) => c && String(c.name || '').trim())
            .map((c) => validate(coreSetComponentSchema, normalizeComponent(c)));
          const existing = trx.prepare(`SELECT id FROM core_set_components WHERE core_set_id = ?`).all(id).map((r) => r.id);
          const taken = new Set([...existing, ...incoming.map((c) => c.id).filter(Boolean)]);
          const keepIds = new Set();

          for (const c of incoming) {
            const compId = c.id || allocComponentId(trx, id, taken);
            taken.add(compId);
            // A component id belongs to exactly one set: refuse to take over another set's component
            const owner = trx.prepare(`SELECT core_set_id FROM core_set_components WHERE id = ?`).get(compId);
            if (owner && owner.core_set_id !== id) {
              throw new HttpError(409, `Component ${compId} belongs to another core set.`);
            }
            if (!owner && resolveAsset(trx, compId)) {
              throw new HttpError(409, `Property number ${compId} already exists.`);
            }
            keepIds.add(compId);
            if (owner) {
              updateComponent(trx, compId, c, header.accountable_person_name, header.acquisition_date, now);
            } else {
              insertComponent(trx, id, compId, c, header.accountable_person_name, header.acquisition_date, now);
            }
          }

          for (const compId of existing) {
            if (keepIds.has(compId)) continue;
            const loans = activeLoansFor(trx, compId);
            if (loans.length > 0) {
              throw new HttpError(409, `Cannot remove component ${compId}: it is on loan (${loans.map((l) => l.id).join(', ')}).`);
            }
            trx.prepare(`DELETE FROM core_set_components WHERE id = ?`).run(compId);
          }
        }

        const updated = trx.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
        logAudit('Inventory', 'Updated Core Set', header.description, id, 'Success', `Core Set ${id} updated.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, id: after.id });
    }

    if (coreSetMatch && method === 'DELETE') {
      const id = decodeURIComponent(coreSetMatch[1]);
      const before = db.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Core set not found' });

      transaction((trx) => {
        const ids = [id, ...trx.prepare(`SELECT id FROM core_set_components WHERE core_set_id = ?`).all(id).map((r) => r.id)];
        const loans = ids.flatMap((pid) => activeLoansFor(trx, pid));
        if (loans.length > 0) {
          throw new HttpError(409, `Cannot delete ${id}: it (or one of its components) is on loan (${loans.map((l) => l.id).join(', ')}). Process the return first.`);
        }
        trx.prepare(`DELETE FROM core_sets WHERE id = ?`).run(id);
        logAudit('Inventory', 'Deleted Core Set', before.description, id, 'Warning', `Core Set ${id} and all child components deleted.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // Individual component update PUT /api/components/:id
    const compMatch = pathname.match(/^\/components\/([^\/]+)$/);
    if (compMatch && method === 'PUT') {
      const compId = decodeURIComponent(compMatch[1]);
      const body = await parseBody(req);
      const before = db.prepare(`SELECT * FROM core_set_components WHERE id = ?`).get(compId);
      if (!before) return sendJson(res, 404, { error: 'Component not found' });

      const d = validate(coreSetComponentSchema, {
        name: body.name || before.name,
        category: body.category || before.category,
        serial_number: body.serial_number ?? body.serial ?? before.serial_number ?? '',
        condition: body.condition || before.condition,
        status: body.status || before.status,
        accountable_person_name: body.accountable_person_name ?? body.personAccountable ?? before.accountable_person_name ?? '',
        acquisition_date: body.acquisition_date ?? body.acquisitionDate ?? before.acquisition_date ?? undefined,
        notes: body.notes ?? before.notes ?? '',
      });

      const after = transaction((trx) => {
        trx.prepare(`
          UPDATE core_set_components SET
            name = ?, category = ?, serial_number = ?, condition = ?, status = ?,
            accountable_person_name = ?, acquisition_date = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(
          d.name, d.category, d.serial_number, d.condition, d.status,
          d.accountable_person_name, d.acquisition_date ?? null, d.notes, nowIso(), compId
        );
        const updated = trx.prepare(`SELECT * FROM core_set_components WHERE id = ?`).get(compId);
        logAudit('Inventory', 'Updated Component', updated.name, compId, 'Success', `Component ${compId} updated.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, component: after });
    }

    if (compMatch && method === 'DELETE') {
      const compId = decodeURIComponent(compMatch[1]);
      const before = db.prepare(`SELECT * FROM core_set_components WHERE id = ?`).get(compId);
      if (!before) return sendJson(res, 404, { error: 'Component not found' });

      transaction((trx) => {
        const loans = activeLoansFor(trx, compId);
        if (loans.length > 0) {
          throw new HttpError(409, `Cannot delete ${compId}: it is on loan (${loans.map((l) => l.id).join(', ')}). Process the return first.`);
        }
        trx.prepare(`DELETE FROM core_set_components WHERE id = ?`).run(compId);
        logAudit('Inventory', 'Deleted Component', before.name, compId, 'Warning', `Component ${compId} removed.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 5. LOANS & BORROWING ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/loans' && method === 'GET') {
      db.prepare(`UPDATE loans SET status = 'Overdue', updated_at = ? WHERE status = 'Active' AND due_date < ?`).run(nowIso(), today());

      let sql = `SELECT * FROM loans WHERE 1=1`;
      const params = [];
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (id LIKE ? OR item_name LIKE ? OR borrower_name LIKE ? OR property_number LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s);
      }
      sql += ` ORDER BY created_at DESC, rowid DESC`;

      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        item: r.item_name,
        prop: r.property_number,
        itemType: r.item_type,
        borrower: r.borrower_name,
        contact: r.borrower_contact,
        qty: r.quantity,
        purpose: r.purpose,
        date: r.borrow_date,
        due: r.due_date,
        status: r.status,
        returnDate: r.return_date || '',
        condition: r.return_condition || 'Good',
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/loans' && method === 'POST') {
      const rawBody = await parseBody(req);

      const loan = transaction((trx) => {
        const now = nowIso();
        const asset = requireAsset(trx, rawBody.property_number || rawBody.prop);
        const quantity = Number(rawBody.quantity ?? rawBody.qty ?? 1);
        requireQuantityFor(asset, quantity);

        const borrowDate = requireIsoDate(rawBody.borrow_date || rawBody.date || today(), 'Borrow date');
        const dueDate = requireIsoDate(
          rawBody.due_date || rawBody.due || daysFromToday(7),
          'Due date'
        );
        if (borrowDate > today()) throw new HttpError(400, 'Borrow date cannot be in the future.');
        if (dueDate < borrowDate) throw new HttpError(400, 'Due date cannot be before the borrow date.');

        const d = validate(loanSchema, {
          id: rawBody.id ? String(rawBody.id).trim() : undefined,
          property_number: asset.id,
          item_type: asset.type,
          item_name: asset.name,
          borrower_name: String(rawBody.borrower_name || rawBody.borrower || '').trim(),
          borrower_id: rawBody.borrower_id || null,
          borrower_contact: rawBody.borrower_contact || rawBody.contact || 'N/A',
          quantity,
          purpose: rawBody.purpose || 'Classroom / Lab use',
          borrow_date: borrowDate,
          due_date: dueDate,
          status: dueDate < today() ? 'Overdue' : 'Active', // a new loan is never "Returned"
          notes: rawBody.notes || '',
        });

        // Can this be lent right now?
        if (asset.type === 'inventory_item') {
          const available = asset.row.serviceable_quantity;
          if (available < quantity) {
            throw new HttpError(400, `Only ${available} serviceable unit(s) of ${asset.name} are available (requested ${quantity}).`);
          }
        } else if (asset.type === 'core_set') {
          const existing = activeLoansFor(trx, asset.id);
          if (existing.length > 0) throw new HttpError(409, `${asset.name} is already on loan (${existing[0].id}).`);
          const out = trx.prepare(`SELECT id FROM core_set_components WHERE core_set_id = ? AND status = 'Borrowed'`).all(asset.id);
          if (out.length > 0) {
            throw new HttpError(409, `Component(s) of this set are on loan: ${out.map((c) => c.id).join(', ')}.`);
          }
          const csIds = [asset.id, ...trx.prepare(`SELECT id FROM core_set_components WHERE core_set_id = ?`).all(asset.id).map((c) => c.id)];
          const placeholders = csIds.map(() => '?').join(',');
          const openIncident = trx.prepare(`SELECT id FROM incidents WHERE property_number IN (${placeholders}) AND status != 'Resolved' LIMIT 1`).get(...csIds);
          if (openIncident) throw new HttpError(409, `${asset.name} has an unresolved incident (${openIncident.id}) and cannot be borrowed until it is resolved.`);
        } else {
          if (asset.row.condition !== 'Serviceable') {
            throw new HttpError(400, `${asset.name} is not serviceable (${asset.row.condition}) and cannot be lent.`);
          }
          if (asset.row.status !== 'Available') {
            throw new HttpError(409, `${asset.name} is not available (status: ${asset.row.status}).`);
          }
          const setLoans = activeLoansFor(trx, asset.setId);
          if (setLoans.length > 0) {
            throw new HttpError(409, `The core set ${asset.setId} that contains this component is on loan (${setLoans[0].id}).`);
          }
        }

        const id = d.id || generateId('L', 'loans');
        if (d.id && idExists('loans', id)) throw new HttpError(409, `Loan ${id} already exists.`);

        trx.prepare(`
          INSERT INTO loans (
            id, property_number, item_type, item_name, borrower_name, borrower_id,
            borrower_contact, quantity, purpose, borrow_date, due_date, status, notes,
            processed_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, d.property_number, d.item_type, d.item_name, d.borrower_name, d.borrower_id,
          d.borrower_contact, d.quantity, d.purpose, d.borrow_date, d.due_date, d.status, d.notes,
          currentUserId, now, now
        );

        // Take the unit(s) out of circulation
        if (asset.type === 'inventory_item') {
          lendUnits(trx, asset.id, quantity, now);
        } else if (asset.type === 'core_set') {
          trx.prepare(`UPDATE core_sets SET status = 'Borrowed', updated_at = ? WHERE id = ?`).run(now, asset.id);
        } else {
          trx.prepare(`UPDATE core_set_components SET status = 'Borrowed', updated_at = ? WHERE id = ?`).run(now, asset.id);
        }

        const created = { ...d, id };
        logAudit('Loans', 'Logged borrow', asset.name, asset.id, 'Success', `Borrowing transaction ${id} recorded for ${d.borrower_name}.`, null, created, currentUserName);
        return created;
      });
      return sendJson(res, 201, { success: true, id: loan.id, loan });
    }

    const loanReturnMatch = pathname.match(/^\/loans\/([^\/]+)\/return$/);
    if (loanReturnMatch && method === 'POST') {
      const id = decodeURIComponent(loanReturnMatch[1]);
      const body = await parseBody(req);
      const val = loanReturnSchema.safeParse({
        return_date: body.return_date || body.returnDate || undefined,
        return_condition: body.return_condition || body.condition || undefined,
        notes: body.notes,
      });
      if (!val.success) return sendValidationError(res, val.error);

      transaction((trx) => {
        const loan = trx.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
        if (!loan) throw new HttpError(404, 'Loan not found');
        if (loan.status === 'Returned') {
          throw new HttpError(409, `Loan ${id} has already been returned${loan.return_date ? ` on ${loan.return_date}` : ''}.`);
        }

        const returnDate = requireIsoDate(val.data.return_date || today(), 'Return date');
        const condition = val.data.return_condition || 'Good';
        const now = nowIso();

        trx.prepare(`
          UPDATE loans SET
            status = 'Returned', return_date = ?, return_condition = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(returnDate, condition, val.data.notes ?? loan.notes, now, id);

        releaseLoanStock(trx, loan, now);

        logAudit('Loans', 'Processed return', loan.item_name, loan.property_number, 'Success', `Loan ${id} returned by ${loan.borrower_name} in ${condition} condition.`, loan, { returnDate, condition }, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    const loanMatch = pathname.match(/^\/loans\/([^\/]+)$/);
    if (loanMatch && method === 'GET') {
      const id = decodeURIComponent(loanMatch[1]);
      const loan = db.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
      if (!loan) return sendJson(res, 404, { error: 'Loan not found' });
      return sendJson(res, 200, loan);
    }

    if (loanMatch && method === 'PUT') {
      const id = decodeURIComponent(loanMatch[1]);
      const body = await parseBody(req);

      const after = transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Loan not found');

        // Stock was adjusted when the loan was logged, so these can't change afterwards
        const newProp = String(body.property_number || body.prop || before.property_number).trim();
        if (newProp !== before.property_number) {
          throw new HttpError(400, 'The item of a loan cannot be changed. Return this loan and log a new one.');
        }
        const newQty = Number(body.quantity ?? body.qty ?? before.quantity);
        if (newQty !== before.quantity) {
          throw new HttpError(400, 'The quantity of a loan cannot be changed. Return this loan and log a new one.');
        }
        if (body.status === 'Returned' && before.status !== 'Returned') {
          throw new HttpError(400, 'Use "Process Return" to return a loan so the stock is restored.');
        }
        if (before.status === 'Returned' && body.status && body.status !== 'Returned') {
          throw new HttpError(400, 'A returned loan cannot be reopened.');
        }

        const returned = before.status === 'Returned';
        const next = {
          item_name: body.item_name || body.item || before.item_name,
          borrower_name: String(body.borrower_name || body.borrower || before.borrower_name).trim(),
          borrower_contact: String(body.borrower_contact || body.contact || before.borrower_contact || '').trim(),
          purpose: body.purpose || before.purpose,
          borrow_date: body.borrow_date || body.date || before.borrow_date,
          due_date: body.due_date || body.due || before.due_date,
          return_date: returned ? body.return_date || body.returnDate || before.return_date : before.return_date,
          return_condition: returned ? body.return_condition || body.condition || before.return_condition : before.return_condition,
          notes: body.notes ?? before.notes,
        };
        if (!/^\d{11}$/.test(next.borrower_contact)) {
          throw new HttpError(400, 'Contact number must be exactly 11 digits');
        }

        if (returned) {
          const edited = Object.keys(next).filter((k) => k !== 'notes' && String(next[k] ?? '') !== String(before[k] ?? ''));
          if (edited.length > 0) {
            throw new HttpError(400, 'A returned loan is a closed record; only its notes can be edited.');
          }
        } else {
          requireIsoDate(next.borrow_date, 'Borrow date');
          requireIsoDate(next.due_date, 'Due date');
          if (next.borrow_date > today()) throw new HttpError(400, 'Borrow date cannot be in the future.');
          if (next.due_date < next.borrow_date) throw new HttpError(400, 'Due date cannot be before the borrow date.');
        }

        const status = returned ? 'Returned' : next.due_date < today() ? 'Overdue' : 'Active';

        trx.prepare(`
          UPDATE loans SET
            item_name = ?, borrower_name = ?, borrower_contact = ?, purpose = ?, borrow_date = ?,
            due_date = ?, status = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(
          next.item_name, next.borrower_name, next.borrower_contact, next.purpose, next.borrow_date,
          next.due_date, status, next.notes, nowIso(), id
        );

        const updated = trx.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
        logAudit('Loans', 'Updated loan record', updated.item_name, updated.property_number, 'Success', `Loan ${id} updated.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, loan: after });
    }

    if (loanMatch && method === 'DELETE') {
      const id = decodeURIComponent(loanMatch[1]);

      transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Loan not found');

        // Deleting a loan that is still out cancels it: the stock must come back
        const wasOut = before.status !== 'Returned';
        if (wasOut) releaseLoanStock(trx, before, nowIso());

        trx.prepare(`DELETE FROM loans WHERE id = ?`).run(id);
        logAudit('Loans', 'Deleted loan', before.item_name, before.property_number, 'Warning', `Loan ${id} deleted${wasOut ? ' (it was still out; stock restored)' : ''}.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 6. LOAN FOLLOW-UPS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    const loanFollowUpsMatch = pathname.match(/^\/loans\/([^\/]+)\/follow-ups$/);
    if (loanFollowUpsMatch && method === 'GET') {
      const loanId = decodeURIComponent(loanFollowUpsMatch[1]);
      const rows = db.prepare(`SELECT * FROM loan_follow_ups WHERE loan_id = ? ORDER BY created_at DESC, rowid DESC`).all(loanId);
      return sendJson(res, 200, rows);
    }

    if (pathname === '/loan-follow-ups' && method === 'GET') {
      const rows = db.prepare(`SELECT * FROM loan_follow_ups ORDER BY created_at DESC, rowid DESC`).all();
      return sendJson(res, 200, rows);
    }

    if (pathname === '/loan-follow-ups' && method === 'POST') {
      const body = await parseBody(req);
      const val = loanFollowUpSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const id = transaction((trx) => {
        const loan = trx.prepare(`SELECT id, status FROM loans WHERE id = ?`).get(val.data.loan_id);
        if (!loan) throw new HttpError(404, 'Loan not found');
        if (loan.status === 'Returned') throw new HttpError(409, `Loan ${loan.id} has already been returned; no follow-up is needed.`);

        const followUpId = generateId('LF', 'loan_follow_ups');
        trx.prepare(`
          INSERT INTO loan_follow_ups (id, loan_id, follow_up_method, message, sent_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(followUpId, val.data.loan_id, val.data.follow_up_method, val.data.message, currentUserId, nowIso());

        logAudit('Loans', 'Sent overdue follow-up', val.data.loan_id, val.data.loan_id, 'Success', `Follow-up sent via ${val.data.follow_up_method}: ${val.data.message}`, null, val.data, currentUserName);
        return followUpId;
      });
      return sendJson(res, 201, { success: true, id });
    }

    const followUpIdMatch = pathname.match(/^\/loan-follow-ups\/([^\/]+)$/);
    if (followUpIdMatch && method === 'DELETE') {
      const id = decodeURIComponent(followUpIdMatch[1]);
      db.prepare(`DELETE FROM loan_follow_ups WHERE id = ?`).run(id);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 7. INCIDENTS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/incidents' && method === 'GET') {
      let sql = `SELECT * FROM incidents WHERE 1=1`;
      const params = [];
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (id LIKE ? OR equipment_description LIKE ? OR property_number LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s);
      }
      if (query.date) {
        sql += ` AND reported_date = ?`;
        params.push(query.date);
      }
      sql += ` ORDER BY created_at DESC, rowid DESC`;
      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.reported_date,
        desc: r.equipment_description,
        prop: r.property_number,
        cat: r.category,
        qty: r.quantity,
        cond: r.condition,
        type: r.incident_type,
        loc: r.location || '',
        status: r.status,
        notes: r.notes || '',
        reportedBy: r.reported_by_name,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/incidents' && method === 'POST') {
      const rawBody = await parseBody(req);

      const incident = transaction((trx) => {
        const now = nowIso();
        const asset = requireAsset(trx, rawBody.property_number || rawBody.prop);
        const quantity = Number(rawBody.quantity ?? rawBody.qty ?? 1);
        requireQuantityFor(asset, quantity);


        const d = validate(incidentSchema, {
          id: rawBody.id ? String(rawBody.id).trim() : undefined,
          property_number: asset.id,
          equipment_description: rawBody.equipment_description || rawBody.desc || asset.name,
          category: rawBody.category || rawBody.cat || asset.category,
          quantity,
          condition: rawBody.condition || rawBody.cond || 'Defective',
          incident_type: rawBody.incident_type || rawBody.type,
          location: rawBody.location || rawBody.loc || asset.location,
          status: rawBody.status || 'Repairable',
          reported_by_name: rawBody.reported_by_name || rawBody.reportedBy || currentUserName,
          reported_by_id: rawBody.reported_by_id || currentUserId,
          notes: rawBody.notes || '',
          reported_date: requireIsoDate(rawBody.reported_date || rawBody.date || today(), 'Reported date'),
        });

        const id = d.id || generateId('INC', 'incidents');
        if (d.id && idExists('incidents', id)) throw new HttpError(409, `Incident ${id} already exists.`);

        const resolved = d.status === 'Resolved';
        trx.prepare(`
          INSERT INTO incidents (
            id, property_number, equipment_description, category, quantity,
            condition, incident_type, location, status, reported_by_name,
            reported_by_id, notes, reported_date, resolved_date, resolution_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, d.property_number, d.equipment_description, d.category, d.quantity,
          d.condition, d.incident_type, d.location, d.status, d.reported_by_name,
          d.reported_by_id, d.notes, d.reported_date, resolved ? today() : null, resolved ? 'Resolved' : null, now, now
        );

        const created = { ...d, id };
        syncStockHold(trx, id, incidentHold(asset, created), now);

        logAudit('Incidents', 'Added incident', d.equipment_description, d.property_number, 'Success', `Incident ${id} filed for ${d.equipment_description}.`, null, created, currentUserName);
        return created;
      });
      return sendJson(res, 201, { success: true, id: incident.id, incident });
    }

    const incResolveMatch = pathname.match(/^\/incidents\/([^\/]+)\/resolve$/);
    if (incResolveMatch && method === 'POST') {
      const id = decodeURIComponent(incResolveMatch[1]);
      const body = await parseBody(req);
      const val = incidentResolveSchema.safeParse({
        resolved_date: body.resolved_date || body.date || undefined,
        resolution_notes: body.resolution_notes || body.notes || undefined,
      });
      if (!val.success) return sendValidationError(res, val.error);

      transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Incident not found');
        if (before.status === 'Resolved') throw new HttpError(409, `Incident ${id} is already resolved.`);

        const resolvedDate = requireIsoDate(val.data.resolved_date || today(), 'Resolved date');
        const now = nowIso();

        trx.prepare(`
          UPDATE incidents SET
            status = 'Resolved', resolved_date = ?, resolution_notes = ?, updated_at = ?
          WHERE id = ?
        `).run(resolvedDate, val.data.resolution_notes || 'Resolved', now, id);

        // The units this incident was holding go back into service
        syncStockHold(trx, id, null, now);

        logAudit('Incidents', 'Resolved incident', before.equipment_description, before.property_number, 'Success', `Incident ${id} marked as resolved.`, before, { status: 'Resolved', resolvedDate }, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    const incMatch = pathname.match(/^\/incidents\/([^\/]+)$/);
    if (incMatch && method === 'GET') {
      const id = decodeURIComponent(incMatch[1]);
      const r = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Incident not found' });
      return sendJson(res, 200, r);
    }

    if (incMatch && method === 'PUT') {
      const id = decodeURIComponent(incMatch[1]);
      const body = await parseBody(req);

      const after = transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Incident not found');
        const now = nowIso();

        const asset = requireAsset(trx, body.property_number || body.prop || before.property_number);
        const quantity = Number(body.quantity ?? body.qty ?? before.quantity);
        requireQuantityFor(asset, quantity);

        const d = validate(incidentSchema, {
          property_number: asset.id,
          equipment_description: body.equipment_description || body.desc || before.equipment_description,
          category: body.category || body.cat || before.category,
          quantity,
          condition: body.condition || body.cond || before.condition,
          incident_type: body.incident_type || body.type || before.incident_type,
          location: body.location ?? body.loc ?? before.location ?? '',
          status: body.status || before.status,
          reported_by_name: body.reported_by_name || body.reportedBy || before.reported_by_name,
          reported_by_id: before.reported_by_id,
          notes: body.notes ?? before.notes ?? '',
          reported_date: requireIsoDate(body.reported_date || body.date || before.reported_date, 'Reported date'),
        });

        // Closing through the edit form must stamp the resolution, reopening must clear it
        let resolvedDate = before.resolved_date;
        let resolutionNotes = before.resolution_notes;
        if (d.status === 'Resolved' && before.status !== 'Resolved') {
          resolvedDate = body.resolved_date || today();
          resolutionNotes = body.resolution_notes || before.resolution_notes || 'Resolved';
        } else if (d.status !== 'Resolved' && before.status === 'Resolved') {
          resolvedDate = null;
          resolutionNotes = null;
        }

        trx.prepare(`
          UPDATE incidents SET
            property_number = ?, equipment_description = ?, category = ?, quantity = ?, condition = ?,
            incident_type = ?, location = ?, status = ?, notes = ?, reported_by_name = ?, reported_date = ?,
            resolved_date = ?, resolution_notes = ?, updated_at = ?
          WHERE id = ?
        `).run(
          d.property_number, d.equipment_description, d.category, d.quantity, d.condition,
          d.incident_type, d.location, d.status, d.notes, d.reported_by_name, d.reported_date,
          resolvedDate, resolutionNotes, now, id
        );

        syncStockHold(trx, id, incidentHold(asset, d), now);

        // Repairs / replacements tied to this incident always mirror its item and quantity
        trx.prepare(`UPDATE repairs SET property_number = ?, quantity = ?, updated_at = ? WHERE incident_id = ?`).run(d.property_number, d.quantity, now, id);
        trx.prepare(`UPDATE replacements SET property_number = ?, quantity = ?, updated_at = ? WHERE incident_id = ?`).run(d.property_number, d.quantity, now, id);

        const updated = trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
        logAudit('Incidents', 'Updated incident', d.equipment_description, d.property_number, 'Success', `Incident ${id} updated.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, incident: after });
    }

    if (incMatch && method === 'DELETE') {
      const id = decodeURIComponent(incMatch[1]);

      transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Incident not found');
        const now = nowIso();

        // Repairs / replacements tied to this incident are about to lose their link
        // (and with it the incident that was holding their units), so they take over.
        const linkedRepairs = trx.prepare(`SELECT id FROM repairs WHERE incident_id = ?`).all(id);
        const linkedReplacements = trx.prepare(`SELECT id FROM replacements WHERE incident_id = ?`).all(id);

        syncStockHold(trx, id, null, now);
        trx.prepare(`DELETE FROM incidents WHERE id = ?`).run(id);

        for (const { id: repairId } of linkedRepairs) {
          const repair = trx.prepare(`SELECT * FROM repairs WHERE id = ?`).get(repairId);
          syncStockHold(trx, repairId, repairHold(resolveAsset(trx, repair.property_number), repair), now);
        }
        for (const { id: replacementId } of linkedReplacements) {
          const replacement = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(replacementId);
          syncStockHold(trx, replacementId, replacementHold(resolveAsset(trx, replacement.property_number), replacement), now);
        }

        logAudit('Incidents', 'Deleted incident', before.equipment_description, before.property_number, 'Warning', `Incident ${id} removed.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 8. REPAIRS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/repairs' && method === 'GET') {
      let sql = `SELECT * FROM repairs WHERE 1=1`;
      const params = [];
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (id LIKE ? OR equipment_description LIKE ? OR property_number LIKE ? OR technician_name LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s);
      }
      sql += ` ORDER BY created_at DESC, rowid DESC`;
      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.filed_date,
        desc: r.equipment_description,
        prop: r.property_number,
        cat: r.category,
        qty: r.quantity,
        technician: r.technician_name,
        priority: r.priority,
        status: r.status,
        estimatedReturn: r.estimated_return || '',
        notes: r.notes || '',
        incidentId: r.incident_id,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/repairs' && method === 'POST') {
      const rawBody = await parseBody(req);

      const repair = transaction((trx) => {
        const now = nowIso();
        const { incident, asset } = resolveWorkTarget(trx, rawBody);
        const quantity = incident ? incident.quantity : Number(rawBody.quantity ?? rawBody.qty ?? 1);
        if (asset) requireQuantityFor(asset, quantity);

        const status = rawBody.status || 'Pending Pickup';
        const d = validate(repairSchema, {
          id: rawBody.id ? String(rawBody.id).trim() : undefined,
          incident_id: incident ? incident.id : null,
          property_number: incident ? incident.property_number : asset.id,
          equipment_description: rawBody.equipment_description || rawBody.desc || (incident ? incident.equipment_description : asset.name),
          category: rawBody.category || rawBody.cat || (incident ? incident.category : asset.category),
          quantity,
          technician_name: rawBody.technician_name || rawBody.technician || 'Unassigned',
          priority: rawBody.priority || 'Normal',
          status,
          filed_date: requireIsoDate(rawBody.filed_date || rawBody.date || today(), 'Filed date'),
          estimated_return: rawBody.estimated_return || rawBody.estimatedReturn || '',
          completed_date: status === 'Completed' ? rawBody.completed_date || rawBody.completedDate || today() : null,
          notes: rawBody.notes || '',
        });

        const id = d.id || generateId('REP', 'repairs');
        if (d.id && idExists('repairs', id)) throw new HttpError(409, `Repair ${id} already exists.`);

        trx.prepare(`
          INSERT INTO repairs (
            id, incident_id, property_number, equipment_description, category,
            quantity, technician_name, priority, status, filed_date,
            estimated_return, completed_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, d.incident_id, d.property_number, d.equipment_description, d.category,
          d.quantity, d.technician_name, d.priority, d.status, d.filed_date,
          d.estimated_return, d.completed_date, d.notes, now, now
        );

        const created = { ...d, id };
        syncStockHold(trx, id, repairHold(asset, created), now);
        if (incident) cascadeToIncident(trx, incident.id, 'repair', id, d.status, now, currentUserName);

        logAudit('Repairs', 'Logged repair record', d.equipment_description, d.property_number, 'Success', `Repair ${id} logged with technician ${d.technician_name}.`, null, created, currentUserName);
        return created;
      });
      return sendJson(res, 201, { success: true, id: repair.id, repair });
    }

    const repMatch = pathname.match(/^\/repairs\/([^\/]+)$/);
    if (repMatch && method === 'GET') {
      const id = decodeURIComponent(repMatch[1]);
      const r = db.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Repair record not found' });
      return sendJson(res, 200, r);
    }

    if (repMatch && method === 'PUT') {
      const id = decodeURIComponent(repMatch[1]);
      const body = await parseBody(req);

      const after = transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Repair record not found');
        const now = nowIso();

        // The link to an incident is fixed once made; a linked repair always mirrors that incident's item and quantity
        const incident = before.incident_id ? trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(before.incident_id) : null;
        const propertyNumber = incident ? incident.property_number : body.property_number || body.prop || before.property_number;
        const asset = incident ? resolveAsset(trx, propertyNumber) : requireAsset(trx, propertyNumber);
        const quantity = linkedQuantity(incident, body, before.quantity);
        if (asset) requireQuantityFor(asset, quantity);

        const status = body.status || before.status;
        const completedDate =
          status === 'Completed' ? body.completed_date || body.completedDate || before.completed_date || today() : null;

        const d = validate(repairSchema, {
          incident_id: before.incident_id,
          property_number: asset ? asset.id : propertyNumber,
          equipment_description: body.equipment_description || body.desc || before.equipment_description,
          category: body.category || body.cat || before.category,
          quantity,
          technician_name: body.technician_name || body.technician || before.technician_name,
          priority: body.priority || before.priority,
          status,
          filed_date: requireIsoDate(body.filed_date || body.date || before.filed_date, 'Filed date'),
          estimated_return: body.estimated_return ?? body.estimatedReturn ?? before.estimated_return ?? '',
          completed_date: completedDate,
          notes: body.notes ?? before.notes ?? '',
        });

        trx.prepare(`
          UPDATE repairs SET
            property_number = ?, equipment_description = ?, category = ?, quantity = ?, technician_name = ?,
            priority = ?, status = ?, estimated_return = ?, completed_date = ?, notes = ?, filed_date = ?, updated_at = ?
          WHERE id = ?
        `).run(
          d.property_number, d.equipment_description, d.category, d.quantity, d.technician_name,
          d.priority, d.status, d.estimated_return, d.completed_date, d.notes, d.filed_date, now, id
        );

        syncStockHold(trx, id, repairHold(asset, d), now);
        if (incident && before.status !== d.status) {
          cascadeToIncident(trx, incident.id, 'repair', id, d.status, now, currentUserName);
        }

        const updated = trx.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
        logAudit('Repairs', 'Updated repair record', d.equipment_description, d.property_number, 'Success', `Repair ${id} updated to status ${d.status}.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, repair: after });
    }

    if (repMatch && method === 'DELETE') {
      const id = decodeURIComponent(repMatch[1]);

      transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Repair record not found');

        syncStockHold(trx, id, null, nowIso());
        trx.prepare(`DELETE FROM repairs WHERE id = ?`).run(id);
        logAudit('Repairs', 'Deleted repair', before.equipment_description, before.property_number, 'Warning', `Repair record ${id} removed.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 9. REPLACEMENTS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/replacements' && method === 'GET') {
      let sql = `SELECT * FROM replacements WHERE 1=1`;
      const params = [];
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (id LIKE ? OR equipment_description LIKE ? OR property_number LIKE ? OR requested_by_name LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s);
      }
      sql += ` ORDER BY created_at DESC, rowid DESC`;
      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.filed_date,
        desc: r.equipment_description,
        prop: r.property_number,
        cat: r.category,
        qty: r.quantity,
        reason: r.reason,
        status: r.status,
        requestedBy: r.requested_by_name,
        notes: r.notes || '',
        incidentId: r.incident_id,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/replacements' && method === 'POST') {
      const rawBody = await parseBody(req);

      const replacement = transaction((trx) => {
        const now = nowIso();
        const { incident, asset } = resolveWorkTarget(trx, rawBody);
        const quantity = incident ? incident.quantity : Number(rawBody.quantity ?? rawBody.qty ?? 1);
        if (asset) requireQuantityFor(asset, quantity);

        const status = rawBody.status || 'Waiting for Replacement';
        const d = validate(replacementSchema, {
          id: rawBody.id ? String(rawBody.id).trim() : undefined,
          incident_id: incident ? incident.id : null,
          property_number: incident ? incident.property_number : asset.id,
          equipment_description: rawBody.equipment_description || rawBody.desc || (incident ? incident.equipment_description : asset.name),
          category: rawBody.category || rawBody.cat || (incident ? incident.category : asset.category),
          quantity,
          reason: rawBody.reason || 'Beyond Repair',
          status,
          requested_by_name: rawBody.requested_by_name || rawBody.requestedBy || currentUserName,
          approved_by_id: status === 'Completed' ? currentUserId : null,
          filed_date: requireIsoDate(rawBody.filed_date || rawBody.date || today(), 'Filed date'),
          notes: rawBody.notes || '',
        });

        const id = d.id || generateId('RPL', 'replacements');
        if (d.id && idExists('replacements', id)) throw new HttpError(409, `Replacement ${id} already exists.`);

        trx.prepare(`
          INSERT INTO replacements (
            id, incident_id, property_number, equipment_description, category,
            quantity, reason, status, requested_by_name, approved_by_id,
            filed_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, d.incident_id, d.property_number, d.equipment_description, d.category,
          d.quantity, d.reason, d.status, d.requested_by_name, d.approved_by_id,
          d.filed_date, d.notes, now, now
        );

        const created = { ...d, id };
        syncStockHold(trx, id, replacementHold(asset, created), now);
        if (incident) cascadeToIncident(trx, incident.id, 'replacement', id, d.status, now, currentUserName);

        logAudit('Replacements', 'Requested replacement', d.equipment_description, d.property_number, 'Success', `Replacement request ${id} filed for ${d.equipment_description}.`, null, created, currentUserName);
        return created;
      });
      return sendJson(res, 201, { success: true, id: replacement.id, replacement });
    }

    const rplMatch = pathname.match(/^\/replacements\/([^\/]+)$/);
    if (rplMatch && method === 'GET') {
      const id = decodeURIComponent(rplMatch[1]);
      const r = db.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Replacement record not found' });
      return sendJson(res, 200, r);
    }

    if (rplMatch && method === 'PUT') {
      const id = decodeURIComponent(rplMatch[1]);
      const body = await parseBody(req);

      const after = transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Replacement record not found');
        const now = nowIso();

        const incident = before.incident_id ? trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(before.incident_id) : null;
        const propertyNumber = incident ? incident.property_number : body.property_number || body.prop || before.property_number;
        const asset = incident ? resolveAsset(trx, propertyNumber) : requireAsset(trx, propertyNumber);
        const quantity = linkedQuantity(incident, body, before.quantity);
        if (asset) requireQuantityFor(asset, quantity);

        const status = body.status || before.status;
        // Whoever completes a request is recorded as the approver
        const approvedById = status === 'Completed' ? (before.approved_by_id || currentUserId) : null;

        const d = validate(replacementSchema, {
          incident_id: before.incident_id,
          property_number: asset ? asset.id : propertyNumber,
          equipment_description: body.equipment_description || body.desc || before.equipment_description,
          category: body.category || body.cat || before.category,
          quantity,
          reason: body.reason || before.reason,
          status,
          requested_by_name: body.requested_by_name || body.requestedBy || before.requested_by_name,
          approved_by_id: approvedById,
          filed_date: requireIsoDate(body.filed_date || body.date || before.filed_date, 'Filed date'),
          notes: body.notes ?? before.notes ?? '',
        });

        trx.prepare(`
          UPDATE replacements SET
            property_number = ?, equipment_description = ?, category = ?, quantity = ?, reason = ?,
            status = ?, requested_by_name = ?, approved_by_id = ?, notes = ?, filed_date = ?, updated_at = ?
          WHERE id = ?
        `).run(
          d.property_number, d.equipment_description, d.category, d.quantity, d.reason,
          d.status, d.requested_by_name, d.approved_by_id, d.notes, d.filed_date, now, id
        );

        syncStockHold(trx, id, replacementHold(asset, d), now);
        if (incident && before.status !== d.status) {
          cascadeToIncident(trx, incident.id, 'replacement', id, d.status, now, currentUserName);
        }

        const updated = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
        logAudit('Replacements', 'Updated replacement record', d.equipment_description, d.property_number, 'Success', `Replacement ${id} status updated to ${d.status}.`, before, updated, currentUserName);
        return updated;
      });
      return sendJson(res, 200, { success: true, replacement: after });
    }

    const rplCompleteMatch = pathname.match(/^\/replacements\/([^\/]+)\/complete$/);
    if (rplCompleteMatch && method === 'POST') {
      const id = decodeURIComponent(rplCompleteMatch[1]);
      await parseBody(req);

      const completed = transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Replacement record not found');
        if (before.status === 'Completed') throw new HttpError(409, `Replacement ${id} is already completed.`);

        const now = nowIso();
        const incident = before.incident_id ? trx.prepare(`SELECT * FROM incidents WHERE id = ?`).get(before.incident_id) : null;

        trx.prepare(`UPDATE replacements SET status = ?, approved_by_id = ?, updated_at = ? WHERE id = ?`)
          .run('Completed', before.approved_by_id || currentUserId, now, id);

        // A completed replacement releases its units back to serviceable stock.
        syncStockHold(trx, id, null, now);
        if (incident) cascadeToIncident(trx, incident.id, 'replacement', id, 'Completed', now, currentUserName);

        const updated = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
        logAudit('Replacements', 'Completed replacement', updated.equipment_description, updated.property_number, 'Success', `Replacement ${id} completed. Units returned to serviceable stock.`, before, updated, currentUserName);
        return updated;
      });

      return sendJson(res, 200, { success: true, replacement: completed });
    }

    if (rplMatch && method === 'DELETE') {
      const id = decodeURIComponent(rplMatch[1]);

      transaction((trx) => {
        const before = trx.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
        if (!before) throw new HttpError(404, 'Replacement record not found');

        syncStockHold(trx, id, null, nowIso());
        trx.prepare(`DELETE FROM replacements WHERE id = ?`).run(id);
        logAudit('Replacements', 'Deleted replacement', before.equipment_description, before.property_number, 'Warning', `Replacement record ${id} removed.`, before, null, currentUserName);
      });
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 10. AUDIT LOGS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/audit-logs' && method === 'GET') {
      let sql = `SELECT * FROM audit_logs WHERE 1=1`;
      const params = [];

      if (query.module) {
        sql += ` AND module = ?`;
        params.push(query.module);
      }
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      if (query.search) {
        sql += ` AND (id LIKE ? OR details LIKE ? OR action LIKE ? OR affected_item LIKE ? OR property_number LIKE ? OR user_name LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s, s, s);
      }
      // `from` (inclusive) / `to` (exclusive) are ISO timestamps, so the browser can ask for "the local day"
      // without the server needing to know its time zone. (`date` is the older UTC-day form.)
      if (query.from) {
        sql += ` AND created_at >= ?`;
        params.push(query.from);
      }
      if (query.to) {
        sql += ` AND created_at < ?`;
        params.push(query.to);
      }
      if (query.date) {
        sql += ` AND created_at LIKE ?`;
        params.push(`${query.date}%`);
      }
      sql += ` ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`;
      params.push(Math.min(Number(query.limit) || 100, 100000), Number(query.offset) || 0);

      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        time: r.created_at,
        created_at: r.created_at,
        module: r.module,
        action: r.action,
        item: r.affected_item,
        affected_item: r.affected_item,
        prop: r.property_number,
        property_number: r.property_number,
        status: r.status,
        details: r.details,
        before: r.before_state,
        before_state: r.before_state,
        after: r.after_state,
        after_state: r.after_state,
        user_name: r.user_name,
      }));
      return sendJson(res, 200, mapped);
    }

    // 404 for unknown route
    return sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
  } catch (error) {
    // Expected failures (validation, "not enough stock", duplicate id, ...) carry their own status
    if (error instanceof HttpError) {
      return sendJson(res, error.status, error.details ? { error: error.message, details: error.details } : { error: error.message });
    }
    // Database constraint violations are the client's problem, not a server crash
    const dbProblem = describeDbError(error);
    if (dbProblem) {
      return sendJson(res, dbProblem.status, { error: dbProblem.error });
    }

    console.error('API Error:', error);
    return sendJson(res, 500, {
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred',
    });
  }
}
