// server/set-routes.js
// HTTP routes under /api/sets. Every route here is reached only after app.js has checked
// the session token, exactly like the backup routes.
//
//   POST   /sets                    upload the PDF that defines a set (raw file body)
//   POST   /sets                    or, with a JSON body, create a set by hand (no PDF)
//   GET    /sets                    list uploaded sets with coreset / part counts
//   GET    /sets/:id                set details, reviewed parts and its coresets
//   PUT    /sets/:id                rename a set
//   GET    /sets/:id/document       download the original PDF
//   PUT    /sets/:id/parts          save the reviewed, extracted parts list
//   POST   /sets/:id/coresets       create a physical coreset from that parts list
//   POST   /sets/:id/coresets/:csId/components   add a missing part to a coreset
//   DELETE /sets/:id                delete a set (blocked while it still has coresets)
//
// PDF text extraction and OCR happen in the browser; this module only stores the file and
// the parts list the user confirmed. That keeps the server free of runtime dependencies.

import { getDb, transaction, nowIso, today } from './db.js';
import { HttpError } from './errors.js';
import { logAudit } from './audit.js';
import { generateId, nextSequence } from './ids.js';
import { resolveAsset, activeLoansFor } from './stock.js';

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_PARTS = 500;

const CATEGORIES = new Set([
  'Robotics Kit', 'Controller Hub', 'Sensor', 'Motor', 'Battery', 'Controller', 'Accessory',
]);
const CONDITIONS = new Set(['Serviceable', 'Under Repair', 'Defective']);
const STATUSES = new Set(['Available', 'In Repair', 'Borrowed']);

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
  // A truthy return tells app.js the request was handled (it must not fall through to its 404).
  return true;
}

/** Read a JSON request body with a hard size cap. */
function readJson(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_JSON_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, 'The request is too large.'));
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

/** Read the raw PDF body into memory. A set PDF is a few MB at most. */
function readPdf(req) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_PDF_BYTES) {
    return Promise.reject(new HttpError(413, 'That PDF is too large to upload (25 MB limit).'));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_PDF_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, 'That PDF is too large to upload (25 MB limit).'));
      const buffer = Buffer.concat(chunks);
      if (buffer.length < 5 || buffer.subarray(0, 4).toString('latin1') !== '%PDF') {
        return reject(new HttpError(400, 'That file is not a PDF.'));
      }
      resolve(buffer);
    });
    req.on('error', reject);
  });
}

function safeFileName(value) {
  const base = String(value || '')
    .split(/[\\/]/)
    .pop()
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim()
    .slice(0, 120);
  return base || 'set.pdf';
}

function deriveName(fileName) {
  return safeFileName(fileName).replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled set';
}

/** The set name a user typed: trimmed, bounded and not already taken. */
function assertSetName(db, value, excludeId = '') {
  const name = String(value || '').trim().slice(0, 120);
  if (!name) throw new HttpError(400, 'A set name is required.');
  const clash = db.prepare('SELECT id FROM uploaded_sets WHERE lower(name) = lower(?) AND id != ?').get(name, excludeId || '');
  if (clash) throw new HttpError(409, `A set named "${name}" already exists.`);
  return name;
}

/**
 * Insert the uploaded_sets row. The PDF upload and the manual "Add Set" flow both come
 * through here so the two kinds of set stay structurally identical.
 */
function insertSet(db, { name, brand, sourceFileName, status, userName }) {
  const id = generateId('SET', 'uploaded_sets');
  const now = nowIso();
  db.prepare(`
    INSERT INTO uploaded_sets
      (id, name, brand, source_file_name, extraction_status, notes, uploaded_by_name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)
  `).run(id, name, brand, sourceFileName, status, userName || '', now, now);
  return { id, now };
}

function mapSet(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    sourceFileName: row.source_file_name,
    extractionStatus: row.extraction_status,
    notes: row.notes,
    uploadedByName: row.uploaded_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    partCount: row.part_count ?? undefined,
    coresetCount: row.coreset_count ?? undefined,
  };
}

function mapPart(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    quantity: row.quantity,
    sortOrder: row.sort_order,
    included: Boolean(row.included),
    serialNumber: row.serial_number || '',
  };
}

/** Strip the legacy "Motor ×3" suffix so component names can be matched to the set's parts list. */
function basePartName(name) {
  return String(name || '').trim().replace(/\s+×\s*\d+\s*$/u, '').trim().toLowerCase();
}

/** A legacy "Motor ×3" row represents three physical units. */
function componentUnits(name) {
  const match = String(name || '').trim().match(/\s+×\s*(\d+)\s*$/u);
  return match ? Math.max(1, Number(match[1])) : 1;
}

/**
 * Included parts from the uploaded set that are absent (or short of the required
 * quantity) in this coreset. The database trigger only sees rows that exist, so a
 * skipped part would otherwise still be reported as Complete.
 */
function computeMissingParts(db, setId, components) {
  const template = db
    .prepare('SELECT id, name, category, quantity, serial_number FROM set_parts WHERE set_id = ? AND included = 1 ORDER BY sort_order, id')
    .all(setId);
  if (!template.length) return [];

  // Group by normalized name, exactly like the completion check, so duplicate
  // part names aggregate instead of producing repeated warnings.
  const expected = new Map();
  for (const part of template) {
    const key = basePartName(part.name);
    if (!key) continue;
    const entry = expected.get(key) || {
      part,
      quantity: 0,
      name: part.name,
      category: part.category,
      serialNumber: part.serial_number || '',
    };
    entry.quantity += Math.max(1, Number(part.quantity) || 1);
    expected.set(key, entry);
  }

  const actual = new Map();
  for (const component of components) {
    const key = basePartName(component.name);
    if (!key) continue;
    actual.set(key, (actual.get(key) || 0) + componentUnits(component.name));
  }

  const missing = [];
  for (const [key, entry] of expected) {
    const shortfall = entry.quantity - (actual.get(key) || 0);
    if (shortfall > 0) {
      missing.push({
        partId: entry.part.id,
        name: entry.name,
        category: entry.category,
        quantity: entry.quantity,
        missing: shortfall,
        serialNumber: entry.serialNumber,
      });
    }
  }
  return missing;
}

/**
 * A coreset is Complete only when every physical piece is Serviceable/Available AND
 * no part from the uploaded set is missing. Older sets with no saved parts use the
 * trigger rule (all existing components ready).
 */
function computeCompletionStatus(db, setId, components, missingParts) {
  if (!components.length) return 'Incomplete';
  const allReady = components.every(
    (c) => c.condition === 'Serviceable' && c.status === 'Available'
  );
  const shortfalls = missingParts || computeMissingParts(db, setId, components);
  return allReady && shortfalls.length === 0 ? 'Complete' : 'Incomplete';
}

function mapCoreset(db, row, setId) {
  const components = db
    .prepare(`SELECT * FROM core_set_components WHERE core_set_id = ? ORDER BY id`)
    .all(row.id)
    .map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      serial: c.serial_number || '',
      condition: c.condition,
      status: c.status,
      personAccountable: c.accountable_person_name || '',
      acquisitionDate: c.acquisition_date || '',
      notes: c.notes || '',
    }));
  const missingParts = computeMissingParts(db, setId, components);
  const ids = [row.id, ...components.map((c) => c.id)];
  const placeholders = ids.map(() => '?').join(',');
  const hasUnresolvedIncident = ids.length > 0 && Boolean(
    db.prepare(`SELECT 1 FROM incidents WHERE property_number IN (${placeholders}) AND status != 'Resolved' LIMIT 1`).get(...ids)
  );
  return {
    id: row.id,
    category: row.category,
    desc: row.description,
    brand: row.brand,
    loc: row.location,
    status: row.status,
    completionStatus: computeCompletionStatus(db, setId, components, missingParts),
    hasUnresolvedIncident,
    missingParts,
    personAccountable: row.accountable_person_name || '',
    acquisitionDate: row.acquisition_date || '',
    notes: row.notes || '',
    components,
  };
}

/** Validate the reviewed parts rows before they replace the set's template. */
function normalizeParts(input) {
  const rows = Array.isArray(input) ? input : Array.isArray(input?.parts) ? input.parts : null;
  if (!rows) throw new HttpError(400, 'A parts list is required.');
  if (rows.length > MAX_PARTS) throw new HttpError(400, `A set can have at most ${MAX_PARTS} parts.`);
  return rows.map((p, index) => {
    const name = String(p?.name || '').trim().slice(0, 200);
    if (!name) throw new HttpError(400, `Part ${index + 1} needs a name.`);
    const quantity = Number(p.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      throw new HttpError(400, `Part "${name}" has an invalid quantity.`);
    }
    const category = CATEGORIES.has(p.category) ? p.category : 'Accessory';
    const sortOrder = Number.isFinite(Number(p.sortOrder)) ? Number(p.sortOrder) : index;
    return {
      name,
      category,
      quantity,
      sortOrder,
      included: p.included === undefined ? 1 : p.included ? 1 : 0,
      serialNumber: String(p.serialNumber || p.serial_number || '').trim().slice(0, 100),
    };
  });
}

/** Allocate a component id like CS-0003-04 using a per-set, never-reused counter. */
function allocComponentId(db, setId, taken) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const candidate = `${setId}-${String(nextSequence(setId)).padStart(2, '0')}`;
    if (!taken.has(candidate) && !resolveAsset(db, candidate)) return candidate;
  }
  throw new Error(`Could not allocate a component id for ${setId}`);
}

/**
 * Handle a /api/sets/* request. Returns true when it was consumed, false otherwise.
 */
export async function handleSetRequest({ req, res, pathname, method, query, userName }) {
  if (pathname !== '/sets' && !pathname.startsWith('/sets/')) return false;
  const db = getDb();

  // POST /api/sets with a JSON body — create a set by hand, for kits without a PDF.
  // The parts list follows through PUT /sets/:id/parts, exactly like the PDF flow.
  if (pathname === '/sets' && method === 'POST'
      && String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    const body = await readJson(req);
    const name = assertSetName(db, body.name);
    const brand = String(body.brand || '').trim().slice(0, 120) || name;

    const set = transaction(() => {
      const { id } = insertSet(db, { name, brand, sourceFileName: '', status: 'draft', userName });
      logAudit('Inventory', 'Created set', name, id, 'Success',
        `Set ${id} was created by hand.`, null, null, userName);
      const row = db.prepare(`
        SELECT s.*,
          (SELECT COUNT(*) FROM set_parts p WHERE p.set_id = s.id) AS part_count,
          (SELECT COUNT(*) FROM set_coresets c WHERE c.set_id = s.id) AS coreset_count
        FROM uploaded_sets s WHERE s.id = ?
      `).get(id);
      return mapSet(row);
    });
    return sendJson(res, 201, { success: true, set });
  }

  // POST /api/sets — upload the PDF that defines a set.
  if (pathname === '/sets' && method === 'POST') {
    const fileName = safeFileName(
      query.name || req.headers['x-file-name'] || 'set.pdf'
    );
    const pdf = await readPdf(req);
    const name = deriveName(fileName);
    const brand = String(query.brand || '').trim().slice(0, 120) || name;

    const set = transaction(() => {
      const { id, now } = insertSet(db, { name, brand, sourceFileName: fileName, status: 'draft', userName });
      db.prepare(`
        INSERT INTO set_documents (set_id, file_name, mime_type, content, uploaded_at)
        VALUES (?, ?, 'application/pdf', ?, ?)
      `).run(id, fileName, pdf, now);
      logAudit('Inventory', 'Uploaded set document', name, id, 'Success',
        `PDF ${fileName} was uploaded for set ${id}.`, null, null, userName);
      const row = db.prepare(`
        SELECT s.*,
          (SELECT COUNT(*) FROM set_parts p WHERE p.set_id = s.id) AS part_count,
          (SELECT COUNT(*) FROM set_coresets c WHERE c.set_id = s.id) AS coreset_count
        FROM uploaded_sets s WHERE s.id = ?
      `).get(id);
      return mapSet(row);
    });
    return sendJson(res, 201, { success: true, set });
  }

  // GET /api/sets — list the set cards.
  if (pathname === '/sets' && method === 'GET') {
    const rows = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM set_parts p WHERE p.set_id = s.id AND p.included = 1) AS part_count,
        (SELECT COUNT(*) FROM set_coresets c WHERE c.set_id = s.id) AS coreset_count
      FROM uploaded_sets s
      ORDER BY s.created_at DESC, s.rowid DESC
    `).all();
    return sendJson(res, 200, rows.map(mapSet));
  }

  const match = pathname.match(/^\/sets\/([^/]+)(?:\/(parts|coresets|document))?(?:\/([^/]+))?(?:\/(components))?$/);
  if (!match) return false;

  const setId = decodeURIComponent(match[1]);
  const action = match[2] || '';
  const childId = match[3] ? decodeURIComponent(match[3]) : '';
  const subAction = match[4] || '';
  const setRow = db.prepare('SELECT * FROM uploaded_sets WHERE id = ?').get(setId);

  // GET /api/sets/:id/document — the original PDF.
  if (action === 'document' && method === 'GET') {
    if (!setRow) return sendJson(res, 404, { error: 'Set not found' });
    const doc = db.prepare('SELECT * FROM set_documents WHERE set_id = ?').get(setId);
    if (!doc) return sendJson(res, 404, { error: 'The uploaded PDF is no longer available' });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', doc.content.length);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName(doc.file_name)}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(doc.content);
    return true;
  }

  if (!setRow) return sendJson(res, 404, { error: 'Set not found' });

  // GET /api/sets/:id — set, parts and coresets in one response.
  if (!action && method === 'GET') {
    const parts = db.prepare('SELECT * FROM set_parts WHERE set_id = ? ORDER BY sort_order, id').all(setId).map(mapPart);
    const coresets = db.prepare(`
      SELECT cs.* FROM core_sets cs
      JOIN set_coresets link ON link.core_set_id = cs.id
      WHERE link.set_id = ? ORDER BY cs.id
    `).all(setId).map((row) => mapCoreset(db, row, setId));
    const counts = db.prepare(`
      SELECT (SELECT COUNT(*) FROM set_parts WHERE set_id = ? AND included = 1) AS part_count,
             (SELECT COUNT(*) FROM set_coresets WHERE set_id = ?) AS coreset_count
    `).get(setId, setId);
    return sendJson(res, 200, { set: { ...mapSet(setRow), ...counts }, parts, coresets });
  }

  // PUT /api/sets/:id — rename a set whose name came from the wrong PDF.
  if (!action && method === 'PUT') {
    const body = await readJson(req);
    const name = assertSetName(db, body.name, setId);
    transaction(() => {
      db.prepare('UPDATE uploaded_sets SET name = ?, updated_at = ? WHERE id = ?').run(name, nowIso(), setId);
      logAudit('Inventory', 'Renamed set', name, setId, 'Success',
        `Set ${setId} was renamed to "${name}".`, { name: setRow.name }, { name }, userName);
    });
    const updated = db.prepare('SELECT * FROM uploaded_sets WHERE id = ?').get(setId);
    return sendJson(res, 200, { success: true, set: mapSet(updated) });
  }

  // PUT /api/sets/:id/parts — save the reviewed extraction result.
  if (action === 'parts' && method === 'PUT') {
    const body = await readJson(req);
    const parts = normalizeParts(body);
    transaction(() => {
      db.prepare('DELETE FROM set_parts WHERE set_id = ?').run(setId);
      const insert = db.prepare(`
        INSERT INTO set_parts
          (set_id, name, category, quantity, sort_order, included, serial_number, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const now = nowIso();
      parts.forEach((p, index) => insert.run(
        setId, p.name, p.category, p.quantity,
        Number.isFinite(p.sortOrder) ? p.sortOrder : index,
        p.included, p.serialNumber, now
      ));
      db.prepare(`UPDATE uploaded_sets SET extraction_status = 'reviewed', updated_at = ? WHERE id = ?`).run(now, setId);
      logAudit('Inventory', 'Reviewed set parts', setRow.name, setId, 'Success',
        `${parts.length} parts were saved for set ${setId}.`, null, null, userName);
    });
    const saved = db.prepare('SELECT * FROM set_parts WHERE set_id = ? ORDER BY sort_order, id').all(setId).map(mapPart);
    return sendJson(res, 200, { success: true, parts: saved });
  }

  // POST /api/sets/:id/coresets — turn the parts template into a physical coreset.
  if (action === 'coresets' && !childId && !subAction && method === 'POST') {
    const body = await readJson(req);
    const description = String(body.description || body.desc || '').trim().slice(0, 200);
    const location = String(body.location || body.loc || '').trim().slice(0, 200);
    if (!description) throw new HttpError(400, 'Coreset label is required.');
    if (!location) throw new HttpError(400, 'Location is required.');

    const rawComponents = Array.isArray(body.components) ? body.components : [];
    if (rawComponents.length > MAX_PARTS) throw new HttpError(400, `A coreset can have at most ${MAX_PARTS} components.`);
    const components = rawComponents.map((c) => {
      const name = String(c?.name || '').trim().slice(0, 200);
      if (!name) throw new HttpError(400, 'Every component needs a name.');
      return {
        name,
        category: CATEGORIES.has(c.category) ? c.category : 'Accessory',
        serialNumber: String(c.serialNumber || c.serial_number || '').trim().slice(0, 100),
        condition: CONDITIONS.has(c.condition) ? c.condition : 'Serviceable',
        status: STATUSES.has(c.status) ? c.status : 'Available',
      };
    });

    const result = transaction(() => {
      const now = nowIso();
      const id = generateId('CS', 'core_sets');
      if (resolveAsset(db, id)) throw new HttpError(409, `Property number ${id} already exists.`);
      const brand = String(setRow.brand || '').trim() || setRow.name;

      db.prepare(`
        INSERT INTO core_sets (
          id, category, description, brand, location, status, completion_status,
          accountable_person_name, acquisition_date, notes, created_at, updated_at
        ) VALUES (?, 'Robotics Kit', ?, ?, ?, 'Available', 'Incomplete', ?, ?, ?, ?, ?)
      `).run(
        id, description, brand, location,
        String(body.personAccountable || body.accountable_person_name || '').trim().slice(0, 200),
        String(body.acquisitionDate || body.acquisition_date || today()).slice(0, 10),
        String(body.notes || '').trim(), now, now
      );

      const taken = new Set();
      for (const c of components) {
        const compId = allocComponentId(db, id, taken);
        taken.add(compId);
        db.prepare(`
          INSERT INTO core_set_components (
            id, core_set_id, name, category, serial_number, condition, status,
            accountable_person_name, acquisition_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)
        `).run(
          compId, id, c.name, c.category, c.serialNumber, c.condition, c.status,
          '', String(body.acquisitionDate || body.acquisition_date || today()).slice(0, 10), now, now
        );
      }

      db.prepare('INSERT INTO set_coresets (set_id, core_set_id, created_at) VALUES (?, ?, ?)').run(setId, id, now);
      logAudit('Inventory', 'Added coreset from set', description, id, 'Success',
        `Coreset ${id} was created from set ${setId} with ${components.length} components.`,
        null, { id, description, location, components: components.length }, userName);

      const cs = db.prepare(`
        SELECT cs.* FROM core_sets cs
        JOIN set_coresets link ON link.core_set_id = cs.id
        WHERE cs.id = ?
      `).get(id);
      return mapCoreset(db, cs, setId);
    });
    return sendJson(res, 201, { success: true, coreset: result });
  }

  // PUT /api/sets/:id/coresets/:csId — edit the coreset's own details and, optionally, its components.
  if (action === 'coresets' && childId && method === 'PUT') {
    const linked = db.prepare('SELECT 1 FROM set_coresets WHERE set_id = ? AND core_set_id = ?').get(setId, childId);
    if (!linked) throw new HttpError(404, 'Coreset not found in this set');
    const body = await readJson(req);
    const description = String(body.description || '').trim().slice(0, 200);
    const location = String(body.location || '').trim().slice(0, 200);
    if (!description) throw new HttpError(400, 'Coreset label is required.');
    if (!location) throw new HttpError(400, 'Location is required.');
    const status = ['Available', 'Borrowed'].includes(body.status) ? body.status : 'Available';
    transaction(() => {
      const now = nowIso();
      db.prepare(`
        UPDATE core_sets
        SET description = ?, location = ?, status = ?, accountable_person_name = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        description, location, status,
        String(body.personAccountable || '').trim().slice(0, 200),
        String(body.notes || '').trim(), now, childId
      );

      if (Array.isArray(body.components)) {
        const incoming = body.components
          .filter((c) => c && String(c.name || '').trim())
          .map((c) => ({
            id: c.id ? String(c.id).trim() : undefined,
            name: String(c.name || '').trim().slice(0, 200),
            category: CATEGORIES.has(c.category) ? c.category : 'Accessory',
            serial_number: String(c.serial_number ?? c.serial ?? '').trim().slice(0, 100),
            condition: CONDITIONS.has(c.condition) ? c.condition : 'Serviceable',
            status: STATUSES.has(c.status) ? c.status : 'Available',
            notes: String(c.notes || '').trim().slice(0, 500),
          }));

        const existing = db.prepare(`SELECT id FROM core_set_components WHERE core_set_id = ?`).all(childId).map((r) => r.id);
        const taken = new Set([...existing, ...incoming.map((c) => c.id).filter(Boolean)]);
        const keepIds = new Set();
        const csRow = db.prepare('SELECT accountable_person_name, acquisition_date FROM core_sets WHERE id = ?').get(childId);

        for (const c of incoming) {
          let compId = c.id;
          if (compId) {
            const owner = db.prepare(`SELECT core_set_id FROM core_set_components WHERE id = ?`).get(compId);
            if (!owner || owner.core_set_id !== childId) throw new HttpError(409, `Component ${compId} does not belong to this coreset.`);
          } else {
            compId = allocComponentId(db, childId, taken);
            taken.add(compId);
          }
          keepIds.add(compId);

          const owner = db.prepare(`SELECT id FROM core_set_components WHERE id = ?`).get(compId);
          if (owner) {
            db.prepare(`
              UPDATE core_set_components SET
                name = ?, category = ?, serial_number = ?, condition = ?, status = ?, notes = ?, updated_at = ?
              WHERE id = ?
            `).run(c.name, c.category, c.serial_number, c.condition, c.status, c.notes, now, compId);
          } else {
            db.prepare(`
              INSERT INTO core_set_components (
                id, core_set_id, name, category, serial_number, condition, status,
                accountable_person_name, acquisition_date, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              compId, childId, c.name, c.category, c.serial_number, c.condition, c.status,
              String(csRow?.accountable_person_name || '').trim(), csRow?.acquisition_date || today(), c.notes, now, now
            );
          }
        }

        for (const compId of existing) {
          if (keepIds.has(compId)) continue;
          const loans = activeLoansFor(db, compId);
          if (loans.length > 0) throw new HttpError(409, `Cannot remove component ${compId}: it is on loan (${loans.map((l) => l.id).join(', ')}).`);
          db.prepare(`DELETE FROM core_set_components WHERE id = ?`).run(compId);
        }
      }

      logAudit('Inventory', 'Edited coreset', description, childId, 'Success',
        `Coreset ${childId} was edited.`, null, { description, location, status }, userName);
    });
    const cs = db.prepare('SELECT * FROM core_sets WHERE id = ?').get(childId);
    return sendJson(res, 200, { success: true, coreset: mapCoreset(db, cs, setId) });
  }

  // POST /api/sets/:id/coresets/:csId/components — fill a missing part from the set's list.
  if (action === 'coresets' && childId && subAction === 'components' && method === 'POST') {
    const linked = db.prepare('SELECT 1 FROM set_coresets WHERE set_id = ? AND core_set_id = ?').get(setId, childId);
    if (!linked) throw new HttpError(404, 'Coreset not found in this set');
    const cs = db.prepare('SELECT * FROM core_sets WHERE id = ?').get(childId);
    if (!cs) throw new HttpError(404, 'Coreset not found');

    const body = await readJson(req);
    const partId = Number(body.partId);
    if (!Number.isInteger(partId)) throw new HttpError(400, 'A set part is required.');

    const result = transaction(() => {
      const part = db.prepare('SELECT * FROM set_parts WHERE set_id = ? AND id = ? AND included = 1').get(setId, partId);
      if (!part) throw new HttpError(404, 'Part not found in this set');

      const components = db.prepare('SELECT * FROM core_set_components WHERE core_set_id = ? ORDER BY id').all(childId);
      const missing = computeMissingParts(db, setId, components).find((m) => m.partId === part.id);
      if (!missing) throw new HttpError(409, `${part.name} is already present in this coreset.`);

      const targetKey = basePartName(part.name);
      const matching = components
        .filter((c) => basePartName(c.name) === targetKey)
        .sort((a, b) => {
          const ready = (c) => c.condition === 'Serviceable' && c.status === 'Available' ? 0 : 1;
          return ready(a) - ready(b);
        });
      const now = nowIso();
      let affectedId;
      let name;

      if (matching.length > 0) {
        const target = matching[0];
        const oldQty = componentUnits(target.name);
        const newQty = oldQty + missing.missing;
        const baseName = String(target.name || part.name).trim().replace(/\s+×\s*\d+\s*$/u, '').trim() || part.name;
        name = newQty > 1 ? `${baseName} ×${newQty}` : baseName;
        db.prepare(`UPDATE core_set_components SET name = ?, updated_at = ? WHERE id = ?`).run(name, now, target.id);
        affectedId = target.id;
        logAudit('Inventory', 'Restored missing coreset part', name, target.id, 'Success',
          `Part ${part.name} quantity was restored in coreset ${childId}.`, 
          { id: target.id, name: target.name, quantity: oldQty },
          { id: target.id, name, quantity: newQty }, userName);
      } else {
        const taken = new Set(components.map((c) => c.id));
        const compId = allocComponentId(db, childId, taken);
        name = missing.missing > 1 ? `${part.name} ×${missing.missing}` : part.name;
        db.prepare(`
          INSERT INTO core_set_components (
            id, core_set_id, name, category, serial_number, condition, status,
            accountable_person_name, acquisition_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'Serviceable', 'Available', ?, ?, '', ?, ?)
        `).run(
          compId, childId, name,
          CATEGORIES.has(part.category) ? part.category : 'Accessory',
          part.serial_number || '',
          cs.accountable_person_name || '',
          cs.acquisition_date || today(),
          now, now
        );
        affectedId = compId;
        logAudit('Inventory', 'Added missing coreset part', name, compId, 'Success',
          `Part ${part.name} was added to coreset ${childId}.`, null,
          { partId: part.id, name, quantity: missing.missing }, userName);
      }

      const updated = db.prepare('SELECT * FROM core_sets WHERE id = ?').get(childId);
      return mapCoreset(db, updated, setId);
    });
    return sendJson(res, 201, { success: true, coreset: result });
  }

  // DELETE /api/sets/:id/coresets/:csId — remove a coreset (blocked while it has history).
  if (action === 'coresets' && childId && method === 'DELETE') {
    const linked = db.prepare('SELECT 1 FROM set_coresets WHERE set_id = ? AND core_set_id = ?').get(setId, childId);
    if (!linked) throw new HttpError(404, 'Coreset not found in this set');
    const loans = db.prepare(`SELECT COUNT(*) AS count FROM loans WHERE property_number = ? AND status != 'Returned'`).get(childId).count;
    const incidents = db.prepare(`SELECT COUNT(*) AS count FROM incidents WHERE property_number = ? AND status != 'Resolved'`).get(childId).count;
    if (loans || incidents) {
      throw new HttpError(409,
        `Cannot delete ${childId}: it has ${loans} active loan(s) and ${incidents} unresolved incident(s). Return loans and resolve incidents first.`);
    }
    transaction(() => {
      db.prepare('DELETE FROM set_coresets WHERE core_set_id = ?').run(childId);
      db.prepare('DELETE FROM core_set_components WHERE core_set_id = ?').run(childId);
      db.prepare('DELETE FROM core_sets WHERE id = ?').run(childId);
      logAudit('Inventory', 'Deleted coreset', childId, childId, 'Warning',
        `Coreset ${childId} was deleted from set ${setId}.`, null, null, userName);
    });
    return sendJson(res, 200, { success: true });
  }

  // DELETE /api/sets/:id — blocked while the set still has physical coresets.
  if (!action && method === 'DELETE') {
    const count = db.prepare('SELECT COUNT(*) AS count FROM set_coresets WHERE set_id = ?').get(setId).count;
    if (count > 0) {
      throw new HttpError(409,
        `Cannot delete ${setRow.name}: it still has ${count} coreset${count === 1 ? '' : 's'}. Delete those first.`);
    }
    transaction(() => {
      db.prepare('DELETE FROM uploaded_sets WHERE id = ?').run(setId);
      logAudit('Inventory', 'Deleted set document', setRow.name, setId, 'Warning',
        `Set ${setId} and its PDF were deleted.`, { id: setId, name: setRow.name }, null, userName);
    });
    return sendJson(res, 200, { success: true });
  }

  return false;
}

export default handleSetRequest;
