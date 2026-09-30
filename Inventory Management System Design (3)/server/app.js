// server/app.js
// Production API dispatcher and router for Felta Inventory Management System
import crypto from 'node:crypto';
import { getDb, transaction, nowIso } from './db.js';
import {
  hashPassword,
  comparePassword,
  signToken,
  extractAuthUser,
  requireAuth,
  requireRoles,
  ROLES,
} from './auth.js';
import { logAudit } from './audit.js';
import {
  loginSchema,
  registerSchema,
  userUpdateSchema,
  inventoryItemSchema,
  inventoryItemUpdateSchema,
  coreSetSchema,
  coreSetComponentSchema,
  loanSchema,
  loanReturnSchema,
  loanFollowUpSchema,
  incidentSchema,
  incidentResolveSchema,
  repairSchema,
  replacementSchema,
  notificationSchema,
} from './schemas.js';

// Helper to parse JSON body from incoming Node HTTP request
export async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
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

// Helper to send JSON responses with CORS headers
export function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.end(JSON.stringify(data));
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

// Main API request handler
export async function handleApiRequest(req, res) {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname.replace(/^\/api/, '');
  const method = req.method.toUpperCase();
  const db = getDb();
  const query = Object.fromEntries(parsedUrl.searchParams.entries());

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.end();
  }

  // Extract optional authenticated user from Bearer token
  const authUser = extractAuthUser(req);
  const currentUserName = authUser ? authUser.full_name : 'Admin User';
  const currentUserId = authUser ? authUser.id : null;

  try {
    // ═══════════════════════════════════════════════════════════════════════════
    // 1. AUTHENTICATION & USERS
    // ═══════════════════════════════════════════════════════════════════════════

    // POST /api/auth/login
    if (pathname === '/auth/login' && method === 'POST') {
      const body = await parseBody(req);
      const val = loginSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(val.data.email);
      if (!user) {
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }

      if (!user.is_active) {
        return sendJson(res, 403, { error: 'Account is deactivated. Contact administrator.' });
      }

      const match = comparePassword(val.data.password, user.password_hash);
      if (!match) {
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }

      const token = signToken(user);
      const userRes = {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        contact_number: user.contact_number,
      };

      logAudit('Users', 'User Login', user.full_name, user.id, 'Success', `User ${user.email} logged in.`, null, null, user.full_name);
      return sendJson(res, 200, { success: true, token, user: userRes });
    }

    // POST /api/auth/register
    if (pathname === '/auth/register' && method === 'POST') {
      const body = await parseBody(req);
      const val = registerSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(val.data.email);
      if (existing) {
        return sendJson(res, 409, { error: 'A user with this email address already exists' });
      }

      const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const hash = hashPassword(val.data.password);
      const now = nowIso();

      db.prepare(`
        INSERT INTO users (id, full_name, email, password_hash, role, contact_number, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, val.data.full_name, val.data.email, hash, val.data.role, val.data.contact_number, now, now);

      const user = {
        id,
        full_name: val.data.full_name,
        email: val.data.email,
        role: val.data.role,
        contact_number: val.data.contact_number,
      };
      const token = signToken(user);

      logAudit('Users', 'User Registration', user.full_name, id, 'Success', `Registered new user ${user.email}.`, null, user, user.full_name);
      return sendJson(res, 201, { success: true, token, user });
    }

    // GET /api/auth/me
    if (pathname === '/auth/me' && method === 'GET') {
      const user = requireAuth(req, res);
      if (!user) return;

      const dbUser = db.prepare(`SELECT id, full_name, email, role, contact_number, is_active, created_at FROM users WHERE id = ?`).get(user.id);
      if (!dbUser || !dbUser.is_active) {
        return sendJson(res, 401, { error: 'User session is invalid or user deactivated' });
      }
      return sendJson(res, 200, { user: dbUser });
    }

    // GET /api/users
    if (pathname === '/users' && method === 'GET') {
      const rows = db.prepare(`SELECT id, full_name, email, role, contact_number, is_active, created_at, updated_at FROM users ORDER BY full_name ASC`).all();
      return sendJson(res, 200, rows);
    }

    // GET /api/users/:id
    const userMatch = pathname.match(/^\/users\/([^\/]+)$/);
    if (userMatch && method === 'GET') {
      const id = decodeURIComponent(userMatch[1]);
      const user = db.prepare(`SELECT id, full_name, email, role, contact_number, is_active, created_at, updated_at FROM users WHERE id = ?`).get(id);
      if (!user) return sendJson(res, 404, { error: 'User not found' });
      return sendJson(res, 200, user);
    }

    // PUT /api/users/:id
    if (userMatch && method === 'PUT') {
      const id = decodeURIComponent(userMatch[1]);
      const body = await parseBody(req);
      const val = userUpdateSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const before = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'User not found' });

      let newHash = before.password_hash;
      if (val.data.password) {
        newHash = hashPassword(val.data.password);
      }

      db.prepare(`
        UPDATE users SET
          full_name = COALESCE(?, full_name),
          email = COALESCE(?, email),
          password_hash = ?,
          role = COALESCE(?, role),
          contact_number = COALESCE(?, contact_number),
          is_active = COALESCE(?, is_active),
          updated_at = ?
        WHERE id = ?
      `).run(
        val.data.full_name || null,
        val.data.email || null,
        newHash,
        val.data.role || null,
        val.data.contact_number || null,
        val.data.is_active !== undefined ? val.data.is_active : null,
        nowIso(),
        id
      );

      const updated = db.prepare(`SELECT id, full_name, email, role, contact_number, is_active, updated_at FROM users WHERE id = ?`).get(id);
      logAudit('Users', 'Updated user profile', updated.full_name, id, 'Success', `Updated details for user ${id}.`, before, updated, currentUserName);
      return sendJson(res, 200, { success: true, user: updated });
    }

    // DELETE /api/users/:id
    if (userMatch && method === 'DELETE') {
      const id = decodeURIComponent(userMatch[1]);
      const before = db.prepare(`SELECT id, full_name, email FROM users WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'User not found' });

      db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
      logAudit('Users', 'Deleted user', before.full_name, id, 'Warning', `Deleted user account ${id}.`, before, null, currentUserName);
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

      return sendJson(res, 200, {
        totalIncidents: String(totalIncidents),
        totalIncidentsChange: '+4% from last month',
        brokenItems: String(brokenCount),
        brokenItemsDesc: 'Requires immediate action',
        defectiveItems: String(defectiveCount),
        defectiveItemsDesc: 'Needs assessment',
        surrenderedItems: String(surrenderedCount),
        surrenderedItemsDesc: 'Pending replacement',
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

    if (pathname === '/dashboard/trends' && method === 'GET') {
      return sendJson(res, 200, [
        { name: 'Mon', incidents: 4, repairs: 2 },
        { name: 'Tue', incidents: 3, repairs: 1 },
        { name: 'Wed', incidents: 2, repairs: 5 },
        { name: 'Thu', incidents: 7, repairs: 3 },
        { name: 'Fri', incidents: 1, repairs: 4 },
        { name: 'Sat', incidents: 0, repairs: 0 },
        { name: 'Sun', incidents: 0, repairs: 0 },
      ]);
    }

    if (pathname === '/dashboard/recent-activity' && method === 'GET') {
      const logs = db.prepare(`SELECT id, action, affected_item as item, user_name as user, created_at as time FROM audit_logs ORDER BY created_at DESC LIMIT 5`).all();
      return sendJson(res, 200, logs);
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
        description: r.description,
        brand: r.brand,
        serial: r.serial_number || '',
        serial_number: r.serial_number || '',
        kit: r.kit_reference || '-',
        kit_reference: r.kit_reference || '-',
        total: r.total_quantity,
        total_quantity: r.total_quantity,
        serviceable: r.serviceable_quantity,
        serviceable_quantity: r.serviceable_quantity,
        repair: r.repair_quantity,
        repair_quantity: r.repair_quantity,
        replace: r.replace_quantity,
        replace_quantity: r.replace_quantity,
        loc: r.location,
        location: r.location,
        status: r.status,
        personAccountable: r.accountable_person_name || '',
        accountable_person_name: r.accountable_person_name || '',
        accountable_person_id: r.accountable_person_id,
        acquisitionDate: r.acquisition_date || '',
        acquisition_date: r.acquisition_date || '',
        notes: r.notes || '',
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/inventory' && method === 'POST') {
      const rawBody = await parseBody(req);

      // Normalize frontend field aliases
      const normalized = {
        id: rawBody.id || `PROP-${Math.floor(1000 + Math.random() * 9000)}`,
        category: rawBody.category,
        description: rawBody.description || rawBody.desc,
        brand: rawBody.brand,
        serial_number: rawBody.serial_number || rawBody.serial || '',
        kit_reference: rawBody.kit_reference || rawBody.kit || '-',
        total_quantity: Number(rawBody.total_quantity ?? rawBody.total ?? 0),
        serviceable_quantity: Number(rawBody.serviceable_quantity ?? rawBody.serviceable ?? 0),
        repair_quantity: Number(rawBody.repair_quantity ?? rawBody.repair ?? 0),
        replace_quantity: Number(rawBody.replace_quantity ?? rawBody.replace ?? 0),
        location: rawBody.location || rawBody.loc || 'Storage',
        status: rawBody.status,
        accountable_person_id: rawBody.accountable_person_id || null,
        accountable_person_name: rawBody.accountable_person_name || rawBody.personAccountable || '',
        acquisition_date: rawBody.acquisition_date || rawBody.acquisitionDate || nowIso().slice(0, 10),
        notes: rawBody.notes || '',
      };

      // Compute stock status if missing
      if (!normalized.status) {
        normalized.status =
          normalized.serviceable_quantity === 0
            ? 'Out of Stock'
            : normalized.serviceable_quantity <= 5
            ? 'Low Stock'
            : 'In Stock';
      }

      const val = inventoryItemSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const d = val.data;
      const now = nowIso();

      db.prepare(`
        INSERT INTO inventory_items (
          id, category, description, brand, serial_number, kit_reference,
          total_quantity, serviceable_quantity, repair_quantity, replace_quantity,
          location, status, accountable_person_id, accountable_person_name,
          acquisition_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        d.id, d.category, d.description, d.brand, d.serial_number, d.kit_reference,
        d.total_quantity, d.serviceable_quantity, d.repair_quantity, d.replace_quantity,
        d.location, d.status, d.accountable_person_id, d.accountable_person_name,
        d.acquisition_date, d.notes, now, now
      );

      logAudit('Inventory', 'Added new item', d.description, d.id, 'Success', `Item ${d.id} created in inventory.`, null, d, currentUserName);
      return sendJson(res, 201, { success: true, id: d.id, item: d });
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

      const total = Number(rawBody.total_quantity ?? rawBody.total ?? before.total_quantity);
      const serviceable = Number(rawBody.serviceable_quantity ?? rawBody.serviceable ?? before.serviceable_quantity);
      const repair = Number(rawBody.repair_quantity ?? rawBody.repair ?? before.repair_quantity);
      const replace = Number(rawBody.replace_quantity ?? rawBody.replace ?? before.replace_quantity);

      if (total !== serviceable + repair + replace) {
        return sendJson(res, 400, {
          error: 'Validation Error',
          details: [{ field: 'total_quantity', message: 'Total quantity must equal serviceable + repair + replace quantities' }],
        });
      }

      let status = rawBody.status || before.status;
      if (!rawBody.status) {
        status = serviceable === 0 ? 'Out of Stock' : serviceable <= 5 ? 'Low Stock' : 'In Stock';
      }

      const desc = rawBody.description || rawBody.desc || before.description;
      const brand = rawBody.brand || before.brand;
      const serial = rawBody.serial_number ?? rawBody.serial ?? before.serial_number;
      const kit = rawBody.kit_reference ?? rawBody.kit ?? before.kit_reference;
      const loc = rawBody.location || rawBody.loc || before.location;
      const personName = rawBody.accountable_person_name ?? rawBody.personAccountable ?? before.accountable_person_name;
      const acqDate = rawBody.acquisition_date ?? rawBody.acquisitionDate ?? before.acquisition_date;
      const notes = rawBody.notes ?? before.notes;
      const now = nowIso();

      db.prepare(`
        UPDATE inventory_items SET
          category = COALESCE(?, category),
          description = ?,
          brand = ?,
          serial_number = ?,
          kit_reference = ?,
          total_quantity = ?,
          serviceable_quantity = ?,
          repair_quantity = ?,
          replace_quantity = ?,
          location = ?,
          status = ?,
          accountable_person_name = ?,
          acquisition_date = ?,
          notes = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        rawBody.category || null,
        desc,
        brand,
        serial,
        kit,
        total,
        serviceable,
        repair,
        replace,
        loc,
        status,
        personName,
        acqDate,
        notes,
        now,
        id
      );

      const after = db.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
      logAudit('Inventory', 'Updated inventory item', desc, id, 'Success', `Item ${id} updated.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, item: after });
    }

    if (invItemMatch && method === 'DELETE') {
      const id = decodeURIComponent(invItemMatch[1]);
      const before = db.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Inventory item not found' });

      db.prepare(`DELETE FROM inventory_items WHERE id = ?`).run(id);
      logAudit('Inventory', 'Deleted inventory item', before.description, id, 'Warning', `Item ${id} removed from inventory.`, before, null, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 4. CORE SETS & COMPONENTS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/core-sets' && method === 'GET') {
      const sets = db.prepare(`SELECT * FROM core_sets ORDER BY id ASC`).all();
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
            serial_number: c.serial_number || '',
            condition: c.condition,
            status: c.status,
            personAccountable: c.accountable_person_name || '',
            accountable_person_name: c.accountable_person_name || '',
            acquisitionDate: c.acquisition_date || '',
            acquisition_date: c.acquisition_date || '',
            notes: c.notes || '',
          }));

        return {
          id: cs.id,
          category: cs.category,
          desc: cs.description,
          description: cs.description,
          brand: cs.brand,
          loc: cs.location,
          location: cs.location,
          status: cs.status,
          completionStatus: cs.completion_status,
          completion_status: cs.completion_status,
          personAccountable: cs.accountable_person_name || '',
          accountable_person_name: cs.accountable_person_name || '',
          acquisitionDate: cs.acquisition_date || '',
          acquisition_date: cs.acquisition_date || '',
          notes: cs.notes || '',
          components: setComps,
        };
      });

      return sendJson(res, 200, mapped);
    }

    if (pathname === '/core-sets' && method === 'POST') {
      const rawBody = await parseBody(req);
      const id = rawBody.id || `CS-${Math.floor(1000 + Math.random() * 9000)}`;

      const normalized = {
        id,
        category: rawBody.category || 'Robotics Kit',
        description: rawBody.description || rawBody.desc || 'New Core Set',
        brand: rawBody.brand || 'VEX',
        location: rawBody.location || rawBody.loc || 'Room 101',
        status: rawBody.status || 'In Stock',
        completion_status: rawBody.completion_status || rawBody.completionStatus || 'Incomplete',
        accountable_person_id: rawBody.accountable_person_id || null,
        accountable_person_name: rawBody.accountable_person_name || rawBody.personAccountable || '',
        acquisition_date: rawBody.acquisition_date || rawBody.acquisitionDate || nowIso().slice(0, 10),
        notes: rawBody.notes || '',
        components: rawBody.components || [],
      };

      const val = coreSetSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const cs = val.data;
      const now = nowIso();

      transaction((trx) => {
        trx.prepare(`
          INSERT INTO core_sets (
            id, category, description, brand, location, status, completion_status,
            accountable_person_id, accountable_person_name, acquisition_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          cs.id, cs.category, cs.description, cs.brand, cs.location, cs.status, cs.completion_status,
          cs.accountable_person_id, cs.accountable_person_name, cs.acquisition_date, cs.notes, now, now
        );

        if (Array.isArray(cs.components) && cs.components.length > 0) {
          const insertComp = trx.prepare(`
            INSERT INTO core_set_components (
              id, core_set_id, name, category, serial_number, condition, status,
              accountable_person_id, accountable_person_name, acquisition_date, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          cs.components.forEach((c, idx) => {
            const compId = c.id || `${cs.id}-${String(idx + 1).padStart(2, '0')}`;
            insertComp.run(
              compId, cs.id, c.name, c.category, c.serial_number || '',
              c.condition || 'Serviceable', c.status || 'Available',
              c.accountable_person_id || null, c.accountable_person_name || cs.accountable_person_name,
              c.acquisition_date || cs.acquisition_date, c.notes || '', now, now
            );
          });
        }
      });

      logAudit('Inventory', 'Added new Core Set', cs.description, cs.id, 'Success', `Core Set ${cs.id} created with ${cs.components?.length || 0} components.`, null, cs, currentUserName);
      return sendJson(res, 201, { success: true, id: cs.id });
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

      const desc = rawBody.description || rawBody.desc || before.description;
      const brand = rawBody.brand || before.brand;
      const loc = rawBody.location || rawBody.loc || before.location;
      const status = rawBody.status || before.status;
      const compStatus = rawBody.completion_status || rawBody.completionStatus || before.completion_status;
      const personName = rawBody.accountable_person_name ?? rawBody.personAccountable ?? before.accountable_person_name;
      const acqDate = rawBody.acquisition_date ?? rawBody.acquisitionDate ?? before.acquisition_date;
      const notes = rawBody.notes ?? before.notes;
      const now = nowIso();

      transaction((trx) => {
        trx.prepare(`
          UPDATE core_sets SET
            category = COALESCE(?, category),
            description = ?,
            brand = ?,
            location = ?,
            status = ?,
            completion_status = ?,
            accountable_person_name = ?,
            acquisition_date = ?,
            notes = ?,
            updated_at = ?
          WHERE id = ?
        `).run(rawBody.category || null, desc, brand, loc, status, compStatus, personName, acqDate, notes, now, id);

        if (Array.isArray(rawBody.components)) {
          for (let i = 0; i < rawBody.components.length; i++) {
            const c = rawBody.components[i];
            const compId = c.id || `${id}-${String(i + 1).padStart(2, '0')}`;
            trx.prepare(`
              INSERT OR REPLACE INTO core_set_components (
                id, core_set_id, name, category, serial_number, condition, status,
                accountable_person_name, acquisition_date, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM core_set_components WHERE id = ?), ?), ?)
            `).run(
              compId, id, c.name, c.category || 'Accessory', c.serial_number || c.serial || '',
              c.condition || 'Serviceable', c.status || 'Available',
              c.accountable_person_name || personName, c.acquisition_date || acqDate, c.notes || '',
              compId, now, now
            );
          }
        }
      });

      const after = db.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
      logAudit('Inventory', 'Updated Core Set', desc, id, 'Success', `Core Set ${id} updated.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    if (coreSetMatch && method === 'DELETE') {
      const id = decodeURIComponent(coreSetMatch[1]);
      const before = db.prepare(`SELECT * FROM core_sets WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Core set not found' });

      db.prepare(`DELETE FROM core_sets WHERE id = ?`).run(id);
      logAudit('Inventory', 'Deleted Core Set', before.description, id, 'Warning', `Core Set ${id} and all child components deleted.`, before, null, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    // Individual component update PUT /api/components/:id
    const compMatch = pathname.match(/^\/components\/([^\/]+)$/);
    if (compMatch && method === 'PUT') {
      const compId = decodeURIComponent(compMatch[1]);
      const body = await parseBody(req);
      const before = db.prepare(`SELECT * FROM core_set_components WHERE id = ?`).get(compId);
      if (!before) return sendJson(res, 404, { error: 'Component not found' });

      db.prepare(`
        UPDATE core_set_components SET
          condition = COALESCE(?, condition),
          status = COALESCE(?, status),
          notes = COALESCE(?, notes),
          updated_at = ?
        WHERE id = ?
      `).run(body.condition || null, body.status || null, body.notes || null, nowIso(), compId);

      const after = db.prepare(`SELECT * FROM core_set_components WHERE id = ?`).get(compId);
      logAudit('Inventory', 'Updated Component', after.name, compId, 'Success', `Component ${compId} updated.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, component: after });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 5. LOANS & BORROWING ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/loans' && method === 'GET') {
      let sql = `SELECT * FROM loans WHERE 1=1`;
      const params = [];
      if (query.status) {
        sql += ` AND status = ?`;
        params.push(query.status);
      }
      sql += ` ORDER BY created_at DESC`;

      const rows = db.prepare(sql).all(...params);
      const mapped = rows.map((r) => ({
        id: r.id,
        item: r.item_name,
        item_name: r.item_name,
        prop: r.property_number,
        property_number: r.property_number,
        borrower: r.borrower_name,
        borrower_name: r.borrower_name,
        contact: r.borrower_contact,
        borrower_contact: r.borrower_contact,
        qty: r.quantity,
        quantity: r.quantity,
        purpose: r.purpose,
        date: r.borrow_date,
        borrow_date: r.borrow_date,
        due: r.due_date,
        due_date: r.due_date,
        status: r.status,
        returnDate: r.return_date || '',
        return_date: r.return_date || '',
        condition: r.return_condition || 'Good',
        return_condition: r.return_condition || 'Good',
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/loans' && method === 'POST') {
      const rawBody = await parseBody(req);
      const id = rawBody.id || `L-${Math.floor(1000 + Math.random() * 9000)}`;

      const normalized = {
        id,
        property_number: rawBody.property_number || rawBody.prop || 'PROP-0000',
        item_type: rawBody.item_type || rawBody.itemType || 'inventory_item',
        item_name: rawBody.item_name || rawBody.item || 'Equipment',
        borrower_name: rawBody.borrower_name || rawBody.borrower || 'Borrower',
        borrower_id: rawBody.borrower_id || null,
        borrower_contact: rawBody.borrower_contact || rawBody.contact || '',
        quantity: Number(rawBody.quantity ?? rawBody.qty ?? 1),
        purpose: rawBody.purpose || 'Classroom / Lab use',
        borrow_date: rawBody.borrow_date || rawBody.date || nowIso().slice(0, 10),
        due_date: rawBody.due_date || rawBody.due || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        status: rawBody.status || 'Active',
        notes: rawBody.notes || '',
      };

      const val = loanSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const d = val.data;
      const now = nowIso();

      transaction((trx) => {
        trx.prepare(`
          INSERT INTO loans (
            id, property_number, item_type, item_name, borrower_name, borrower_id,
            borrower_contact, quantity, purpose, borrow_date, due_date, status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          d.id, d.property_number, d.item_type, d.item_name, d.borrower_name, d.borrower_id,
          d.borrower_contact, d.quantity, d.purpose, d.borrow_date, d.due_date, d.status, d.notes, now, now
        );

        // Adjust inventory
        const invItem = trx.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(d.property_number);
        if (invItem) {
          const nextServiceable = Math.max(0, invItem.serviceable_quantity - d.quantity);
          const nextTotal = Math.max(invItem.repair_quantity + invItem.replace_quantity, invItem.total_quantity - d.quantity);
          const nextStatus = nextServiceable === 0 ? 'Out of Stock' : nextServiceable <= 5 ? 'Low Stock' : 'In Stock';
          trx.prepare(`UPDATE inventory_items SET total_quantity = ?, serviceable_quantity = ?, status = ?, updated_at = ? WHERE id = ?`).run(nextTotal, nextServiceable, nextStatus, now, d.property_number);
        } else {
          // Adjust component if applicable
          trx.prepare(`UPDATE core_set_components SET status = 'Borrowed', updated_at = ? WHERE id = ?`).run(now, d.property_number);
        }
      });

      logAudit('Loans', 'Logged borrow', d.item_name, d.property_number, 'Success', `Borrowing transaction ${d.id} recorded for ${d.borrower_name}.`, null, d, currentUserName);
      return sendJson(res, 201, { success: true, id: d.id, loan: d });
    }

    const loanReturnMatch = pathname.match(/^\/loans\/([^\/]+)\/return$/);
    if (loanReturnMatch && method === 'POST') {
      const id = decodeURIComponent(loanReturnMatch[1]);
      const body = await parseBody(req);
      const val = loanReturnSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const loan = db.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
      if (!loan) return sendJson(res, 404, { error: 'Loan not found' });

      const returnDate = val.data.return_date || nowIso().slice(0, 10);
      const condition = val.data.return_condition || 'Good';
      const now = nowIso();

      transaction((trx) => {
        trx.prepare(`
          UPDATE loans SET
            status = 'Returned', return_date = ?, return_condition = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(returnDate, condition, val.data.notes || loan.notes, now, id);

        // Restore item serviceable and total quantity
        const invItem = trx.prepare(`SELECT * FROM inventory_items WHERE id = ?`).get(loan.property_number);
        if (invItem) {
          const nextServiceable = invItem.serviceable_quantity + loan.quantity;
          const nextTotal = invItem.total_quantity + loan.quantity;
          const nextStatus = nextServiceable === 0 ? 'Out of Stock' : nextServiceable <= 5 ? 'Low Stock' : 'In Stock';
          trx.prepare(`UPDATE inventory_items SET total_quantity = ?, serviceable_quantity = ?, status = ?, updated_at = ? WHERE id = ?`).run(nextTotal, nextServiceable, nextStatus, now, loan.property_number);
        } else {
          trx.prepare(`UPDATE core_set_components SET status = 'Available', updated_at = ? WHERE id = ?`).run(now, loan.property_number);
        }
      });

      logAudit('Loans', 'Processed return', loan.item_name, loan.property_number, 'Success', `Loan ${id} returned by ${loan.borrower_name} in ${condition} condition.`, loan, { returnDate, condition }, currentUserName);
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
      const before = db.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Loan not found' });

      const now = nowIso();
      db.prepare(`
        UPDATE loans SET
          item_name = COALESCE(?, item_name),
          property_number = COALESCE(?, property_number),
          borrower_name = COALESCE(?, borrower_name),
          borrower_contact = COALESCE(?, borrower_contact),
          quantity = COALESCE(?, quantity),
          purpose = COALESCE(?, purpose),
          borrow_date = COALESCE(?, borrow_date),
          due_date = COALESCE(?, due_date),
          status = COALESCE(?, status),
          return_date = COALESCE(?, return_date),
          return_condition = COALESCE(?, return_condition),
          notes = COALESCE(?, notes),
          updated_at = ?
        WHERE id = ?
      `).run(
        body.item_name || body.item || null,
        body.property_number || body.prop || null,
        body.borrower_name || body.borrower || null,
        body.borrower_contact || body.contact || null,
        body.quantity ?? body.qty ?? null,
        body.purpose || null,
        body.borrow_date || body.date || null,
        body.due_date || body.due || null,
        body.status || null,
        body.return_date || body.returnDate || null,
        body.return_condition || body.condition || null,
        body.notes || null,
        now,
        id
      );

      const after = db.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
      logAudit('Loans', 'Updated loan record', after.item_name, after.property_number, 'Success', `Loan ${id} updated.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, loan: after });
    }

    if (loanMatch && method === 'DELETE') {
      const id = decodeURIComponent(loanMatch[1]);
      const before = db.prepare(`SELECT * FROM loans WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Loan not found' });

      db.prepare(`DELETE FROM loans WHERE id = ?`).run(id);
      logAudit('Loans', 'Deleted loan', before.item_name, before.property_number, 'Warning', `Loan ${id} deleted.`, before, null, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 6. LOAN FOLLOW-UPS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    const loanFollowUpsMatch = pathname.match(/^\/loans\/([^\/]+)\/follow-ups$/);
    if (loanFollowUpsMatch && method === 'GET') {
      const loanId = decodeURIComponent(loanFollowUpsMatch[1]);
      const rows = db.prepare(`SELECT * FROM loan_follow_ups WHERE loan_id = ? ORDER BY created_at DESC`).all(loanId);
      return sendJson(res, 200, rows);
    }

    if (pathname === '/loan-follow-ups' && method === 'GET') {
      const rows = db.prepare(`SELECT * FROM loan_follow_ups ORDER BY created_at DESC`).all();
      return sendJson(res, 200, rows);
    }

    if (pathname === '/loan-follow-ups' && method === 'POST') {
      const body = await parseBody(req);
      const val = loanFollowUpSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const id = `LF-${crypto.randomUUID().slice(0, 8)}`;
      const now = nowIso();

      db.prepare(`
        INSERT INTO loan_follow_ups (id, loan_id, follow_up_method, message, sent_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, val.data.loan_id, val.data.follow_up_method, val.data.message, val.data.sent_by || currentUserId, now);

      logAudit('Loans', 'Sent overdue follow-up', val.data.loan_id, val.data.loan_id, 'Success', `Follow-up sent via ${val.data.follow_up_method}: ${val.data.message}`, null, val.data, currentUserName);
      return sendJson(res, 201, { success: true, id });
    }

    const followUpIdMatch = pathname.match(/^\/loan-follow-ups\/([^\/]+)$/);
    if (followUpIdMatch && method === 'DELETE') {
      const id = decodeURIComponent(followUpIdMatch[1]);
      db.prepare(`DELETE FROM loan_follow_ups WHERE id = ?`).run(id);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 7. INCIDENTS ROUTES (FIXES FRONTEND PUT 404!)
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/incidents' && method === 'GET') {
      const rows = db.prepare(`SELECT * FROM incidents ORDER BY created_at DESC`).all();
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.reported_date,
        reported_date: r.reported_date,
        desc: r.equipment_description,
        equipment_description: r.equipment_description,
        prop: r.property_number,
        property_number: r.property_number,
        cat: r.category,
        category: r.category,
        qty: r.quantity,
        quantity: r.quantity,
        cond: r.condition,
        condition: r.condition,
        type: r.incident_type,
        incident_type: r.incident_type,
        loc: r.location || '',
        location: r.location || '',
        status: r.status,
        notes: r.notes || '',
        reportedBy: r.reported_by_name,
        reported_by_name: r.reported_by_name,
        resolved_date: r.resolved_date,
        resolution_notes: r.resolution_notes,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/incidents' && method === 'POST') {
      const rawBody = await parseBody(req);
      const id = rawBody.id || `INC-${Math.floor(2000 + Math.random() * 8000)}`;

      const normalized = {
        id,
        property_number: rawBody.property_number || rawBody.prop || 'PROP-0000',
        equipment_description: rawBody.equipment_description || rawBody.desc || 'Equipment',
        category: rawBody.category || rawBody.cat || 'Accessory',
        quantity: Number(rawBody.quantity ?? rawBody.qty ?? 1),
        condition: rawBody.condition || rawBody.cond || 'Defective',
        incident_type: rawBody.incident_type || rawBody.type || 'Physical Damage',
        location: rawBody.location || rawBody.loc || 'Room 101',
        status: rawBody.status || 'Repairable',
        reported_by_name: rawBody.reported_by_name || rawBody.reportedBy || currentUserName,
        reported_by_id: rawBody.reported_by_id || currentUserId,
        notes: rawBody.notes || '',
        reported_date: rawBody.reported_date || rawBody.date || nowIso().slice(0, 10),
      };

      const val = incidentSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const d = val.data;
      const now = nowIso();

      db.prepare(`
        INSERT INTO incidents (
          id, property_number, equipment_description, category, quantity,
          condition, incident_type, location, status, reported_by_name,
          reported_by_id, notes, reported_date, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        d.id, d.property_number, d.equipment_description, d.category, d.quantity,
        d.condition, d.incident_type, d.location, d.status, d.reported_by_name,
        d.reported_by_id, d.notes, d.reported_date, now, now
      );

      logAudit('Incidents', 'Added incident', d.equipment_description, d.property_number, 'Success', `Incident ${d.id} filed for ${d.equipment_description}.`, null, d, currentUserName);
      return sendJson(res, 201, { success: true, id: d.id, incident: d });
    }

    const incResolveMatch = pathname.match(/^\/incidents\/([^\/]+)\/resolve$/);
    if (incResolveMatch && method === 'POST') {
      const id = decodeURIComponent(incResolveMatch[1]);
      const body = await parseBody(req);
      const val = incidentResolveSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const before = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Incident not found' });

      const resolvedDate = val.data.resolved_date || nowIso().slice(0, 10);
      const now = nowIso();

      db.prepare(`
        UPDATE incidents SET
          status = 'Resolved', resolved_date = ?, resolution_notes = ?, updated_at = ?
        WHERE id = ?
      `).run(resolvedDate, val.data.resolution_notes || 'Resolved', now, id);

      logAudit('Incidents', 'Resolved incident', before.equipment_description, id, 'Success', `Incident ${id} marked as resolved.`, before, { status: 'Resolved', resolvedDate }, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    const incMatch = pathname.match(/^\/incidents\/([^\/]+)$/);
    if (incMatch && method === 'GET') {
      const id = decodeURIComponent(incMatch[1]);
      const r = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Incident not found' });
      return sendJson(res, 200, r);
    }

    // CRITICAL: PUT /api/incidents/:id (Called by Incidents.tsx on line 481!)
    if (incMatch && method === 'PUT') {
      const id = decodeURIComponent(incMatch[1]);
      const body = await parseBody(req);
      const before = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Incident not found' });

      const desc = body.equipment_description || body.desc || before.equipment_description;
      const cat = body.category || body.cat || before.category;
      const prop = body.property_number || body.prop || before.property_number;
      const qty = Number(body.quantity ?? body.qty ?? before.quantity);
      const cond = body.condition || body.cond || before.condition;
      const type = body.incident_type || body.type || before.incident_type;
      const loc = body.location || body.loc || before.location;
      const status = body.status || before.status;
      const notes = body.notes ?? before.notes;
      const now = nowIso();

      db.prepare(`
        UPDATE incidents SET
          property_number = ?,
          equipment_description = ?,
          category = ?,
          quantity = ?,
          condition = ?,
          incident_type = ?,
          location = ?,
          status = ?,
          notes = ?,
          updated_at = ?
        WHERE id = ?
      `).run(prop, desc, cat, qty, cond, type, loc, status, notes, now, id);

      const after = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      logAudit('Incidents', 'Updated incident', desc, prop, 'Success', `Incident ${id} updated.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, incident: after });
    }

    if (incMatch && method === 'DELETE') {
      const id = decodeURIComponent(incMatch[1]);
      const before = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Incident not found' });

      db.prepare(`DELETE FROM incidents WHERE id = ?`).run(id);
      logAudit('Incidents', 'Deleted incident', before.equipment_description, id, 'Warning', `Incident ${id} removed.`, before, null, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 8. REPAIRS ROUTES (FIXES FRONTEND PUT 404!)
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/repairs' && method === 'GET') {
      const rows = db.prepare(`SELECT * FROM repairs ORDER BY created_at DESC`).all();
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.filed_date,
        filed_date: r.filed_date,
        desc: r.equipment_description,
        equipment_description: r.equipment_description,
        prop: r.property_number,
        property_number: r.property_number,
        cat: r.category,
        category: r.category,
        qty: r.quantity,
        quantity: r.quantity,
        technician: r.technician_name,
        technician_name: r.technician_name,
        priority: r.priority,
        status: r.status,
        estimatedReturn: r.estimated_return || '',
        estimated_return: r.estimated_return || '',
        completedDate: r.completed_date || '',
        completed_date: r.completed_date || '',
        notes: r.notes || '',
        incidentId: r.incident_id,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/repairs' && method === 'POST') {
      const rawBody = await parseBody(req);
      const id = rawBody.id || `REP-${Math.floor(1000 + Math.random() * 9000)}`;

      const normalized = {
        id,
        incident_id: rawBody.incident_id || rawBody.incidentId || null,
        property_number: rawBody.property_number || rawBody.prop || 'PROP-0000',
        equipment_description: rawBody.equipment_description || rawBody.desc || 'Equipment',
        category: rawBody.category || rawBody.cat || 'Accessory',
        quantity: Number(rawBody.quantity ?? rawBody.qty ?? 1),
        technician_name: rawBody.technician_name || rawBody.technician || 'TechPro Services',
        priority: rawBody.priority || 'Normal',
        status: rawBody.status || 'Pending Pickup',
        filed_date: rawBody.filed_date || rawBody.date || nowIso().slice(0, 10),
        estimated_return: rawBody.estimated_return || rawBody.estimatedReturn || '',
        completed_date: rawBody.completed_date || null,
        notes: rawBody.notes || '',
      };

      const val = repairSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const d = val.data;
      const now = nowIso();

      db.prepare(`
        INSERT INTO repairs (
          id, incident_id, property_number, equipment_description, category,
          quantity, technician_name, priority, status, filed_date,
          estimated_return, completed_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        d.id, d.incident_id, d.property_number, d.equipment_description, d.category,
        d.quantity, d.technician_name, d.priority, d.status, d.filed_date,
        d.estimated_return, d.completed_date, d.notes, now, now
      );

      logAudit('Repairs', 'Logged repair record', d.equipment_description, d.property_number, 'Success', `Repair ${d.id} logged with technician ${d.technician_name}.`, null, d, currentUserName);
      return sendJson(res, 201, { success: true, id: d.id, repair: d });
    }

    const repMatch = pathname.match(/^\/repairs\/([^\/]+)$/);
    if (repMatch && method === 'GET') {
      const id = decodeURIComponent(repMatch[1]);
      const r = db.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Repair record not found' });
      return sendJson(res, 200, r);
    }

    // CRITICAL: PUT /api/repairs/:id (Called by Incidents.tsx on line 496!)
    if (repMatch && method === 'PUT') {
      const id = decodeURIComponent(repMatch[1]);
      const body = await parseBody(req);
      const before = db.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Repair record not found' });

      const desc = body.equipment_description || body.desc || before.equipment_description;
      const prop = body.property_number || body.prop || before.property_number;
      const tech = body.technician_name || body.technician || before.technician_name;
      const priority = body.priority || before.priority;
      const status = body.status || before.status;
      const estReturn = body.estimated_return ?? body.estimatedReturn ?? before.estimated_return;
      const compDate = body.completed_date ?? body.completedDate ?? (status === 'Completed' ? nowIso().slice(0, 10) : before.completed_date);
      const notes = body.notes ?? before.notes;
      const now = nowIso();

      db.prepare(`
        UPDATE repairs SET
          property_number = ?,
          equipment_description = ?,
          category = COALESCE(?, category),
          quantity = COALESCE(?, quantity),
          technician_name = ?,
          priority = ?,
          status = ?,
          estimated_return = ?,
          completed_date = ?,
          notes = ?,
          updated_at = ?
        WHERE id = ?
      `).run(prop, desc, body.category || body.cat || null, body.quantity ?? body.qty ?? null, tech, priority, status, estReturn, compDate, notes, now, id);

      const after = db.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
      logAudit('Repairs', 'Updated repair record', desc, prop, 'Success', `Repair ${id} updated to status ${status}.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, repair: after });
    }

    if (repMatch && method === 'DELETE') {
      const id = decodeURIComponent(repMatch[1]);
      const before = db.prepare(`SELECT * FROM repairs WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Repair record not found' });

      db.prepare(`DELETE FROM repairs WHERE id = ?`).run(id);
      logAudit('Repairs', 'Deleted repair', before.equipment_description, id, 'Warning', `Repair record ${id} removed.`, before, null, currentUserName);
      return sendJson(res, 200, { success: true });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // 9. REPLACEMENTS ROUTES (FIXES FRONTEND PUT 404!)
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/replacements' && method === 'GET') {
      const rows = db.prepare(`SELECT * FROM replacements ORDER BY created_at DESC`).all();
      const mapped = rows.map((r) => ({
        id: r.id,
        date: r.filed_date,
        filed_date: r.filed_date,
        desc: r.equipment_description,
        equipment_description: r.equipment_description,
        prop: r.property_number,
        property_number: r.property_number,
        cat: r.category,
        category: r.category,
        qty: r.quantity,
        quantity: r.quantity,
        reason: r.reason,
        status: r.status,
        requestedBy: r.requested_by_name,
        requested_by_name: r.requested_by_name,
        approved_by_id: r.approved_by_id,
        notes: r.notes || '',
        incidentId: r.incident_id,
      }));
      return sendJson(res, 200, mapped);
    }

    if (pathname === '/replacements' && method === 'POST') {
      const rawBody = await parseBody(req);
      const id = rawBody.id || `RPL-${Math.floor(1000 + Math.random() * 9000)}`;

      const normalized = {
        id,
        incident_id: rawBody.incident_id || rawBody.incidentId || null,
        property_number: rawBody.property_number || rawBody.prop || 'PROP-0000',
        equipment_description: rawBody.equipment_description || rawBody.desc || 'Equipment',
        category: rawBody.category || rawBody.cat || 'Accessory',
        quantity: Number(rawBody.quantity ?? rawBody.qty ?? 1),
        reason: rawBody.reason || 'Beyond Repair',
        status: rawBody.status || 'Pending Approval',
        requested_by_name: rawBody.requested_by_name || rawBody.requestedBy || currentUserName,
        approved_by_id: rawBody.approved_by_id || null,
        filed_date: rawBody.filed_date || rawBody.date || nowIso().slice(0, 10),
        notes: rawBody.notes || '',
      };

      const val = replacementSchema.safeParse(normalized);
      if (!val.success) return sendValidationError(res, val.error);

      const d = val.data;
      const now = nowIso();

      db.prepare(`
        INSERT INTO replacements (
          id, incident_id, property_number, equipment_description, category,
          quantity, reason, status, requested_by_name, approved_by_id,
          filed_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        d.id, d.incident_id, d.property_number, d.equipment_description, d.category,
        d.quantity, d.reason, d.status, d.requested_by_name, d.approved_by_id,
        d.filed_date, d.notes, now, now
      );

      logAudit('Replacements', 'Requested replacement', d.equipment_description, d.property_number, 'Success', `Replacement request ${d.id} filed for ${d.equipment_description}.`, null, d, currentUserName);
      return sendJson(res, 201, { success: true, id: d.id, replacement: d });
    }

    const rplMatch = pathname.match(/^\/replacements\/([^\/]+)$/);
    if (rplMatch && method === 'GET') {
      const id = decodeURIComponent(rplMatch[1]);
      const r = db.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
      if (!r) return sendJson(res, 404, { error: 'Replacement record not found' });
      return sendJson(res, 200, r);
    }

    // CRITICAL: PUT /api/replacements/:id (Called by Incidents.tsx on line 511!)
    if (rplMatch && method === 'PUT') {
      const id = decodeURIComponent(rplMatch[1]);
      const body = await parseBody(req);
      const before = db.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Replacement record not found' });

      const desc = body.equipment_description || body.desc || before.equipment_description;
      const prop = body.property_number || body.prop || before.property_number;
      const reason = body.reason || before.reason;
      const status = body.status || before.status;
      const approvedById = body.approved_by_id ?? before.approved_by_id;
      const notes = body.notes ?? before.notes;
      const now = nowIso();

      db.prepare(`
        UPDATE replacements SET
          property_number = ?,
          equipment_description = ?,
          category = COALESCE(?, category),
          quantity = COALESCE(?, quantity),
          reason = ?,
          status = ?,
          approved_by_id = ?,
          notes = ?,
          updated_at = ?
        WHERE id = ?
      `).run(prop, desc, body.category || body.cat || null, body.quantity ?? body.qty ?? null, reason, status, approvedById, notes, now, id);

      const after = db.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
      logAudit('Replacements', 'Updated replacement record', desc, prop, 'Success', `Replacement ${id} status updated to ${status}.`, before, after, currentUserName);
      return sendJson(res, 200, { success: true, replacement: after });
    }

    if (rplMatch && method === 'DELETE') {
      const id = decodeURIComponent(rplMatch[1]);
      const before = db.prepare(`SELECT * FROM replacements WHERE id = ?`).get(id);
      if (!before) return sendJson(res, 404, { error: 'Replacement record not found' });

      db.prepare(`DELETE FROM replacements WHERE id = ?`).run(id);
      logAudit('Replacements', 'Deleted replacement', before.equipment_description, id, 'Warning', `Replacement record ${id} removed.`, before, null, currentUserName);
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
        sql += ` AND (details LIKE ? OR action LIKE ? OR affected_item LIKE ? OR property_number LIKE ?)`;
        const s = `%${query.search}%`;
        params.push(s, s, s, s);
      }
      sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
      params.push(Number(query.limit) || 100, Number(query.offset) || 0);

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

    // ═══════════════════════════════════════════════════════════════════════════
    // 11. NOTIFICATIONS ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    if (pathname === '/notifications' && method === 'GET') {
      let sql = `SELECT * FROM notifications`;
      const params = [];
      if (currentUserId) {
        sql += ` WHERE user_id IS NULL OR user_id = ?`;
        params.push(currentUserId);
      }
      sql += ` ORDER BY created_at DESC LIMIT 50`;

      const rows = db.prepare(sql).all(...params);
      const unreadCount = rows.filter((r) => !r.is_read).length;
      return sendJson(res, 200, { unreadCount, notifications: rows });
    }

    if (pathname === '/notifications' && method === 'POST') {
      const body = await parseBody(req);
      const val = notificationSchema.safeParse(body);
      if (!val.success) return sendValidationError(res, val.error);

      const id = `NOTIF-${crypto.randomUUID().slice(0, 8)}`;
      const now = nowIso();

      db.prepare(`
        INSERT INTO notifications (id, user_id, title, message, link, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
      `).run(id, val.data.user_id || null, val.data.title, val.data.message, val.data.link || '', now);

      return sendJson(res, 201, { success: true, id });
    }

    const notifReadMatch = pathname.match(/^\/notifications\/([^\/]+)\/read$/);
    if (notifReadMatch && (method === 'PATCH' || method === 'POST' || method === 'PUT')) {
      const id = decodeURIComponent(notifReadMatch[1]);
      db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(id);
      return sendJson(res, 200, { success: true });
    }

    if (pathname === '/notifications/mark-all-read' && method === 'POST') {
      db.prepare(`UPDATE notifications SET is_read = 1`).run();
      return sendJson(res, 200, { success: true });
    }

    const notifMatch = pathname.match(/^\/notifications\/([^\/]+)$/);
    if (notifMatch && method === 'DELETE') {
      const id = decodeURIComponent(notifMatch[1]);
      db.prepare(`DELETE FROM notifications WHERE id = ?`).run(id);
      return sendJson(res, 200, { success: true });
    }

    // 404 for unknown route
    return sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
  } catch (error) {
    console.error('API Error:', error);
    return sendJson(res, 500, {
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred',
    });
  }
}
