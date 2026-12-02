// P4 #9 regression guard: the list endpoints for editable resources must return a
// single field shape when an edit dialog is seeded from them. Returning both the UI
// aliases and the canonical server names (description/total_quantity/...) lets a
// stale canonical value shadow the user's edit when the server prefers it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

function assertNoDup(obj, shortNames, canonicalEchoes) {
  const keys = Object.keys(obj);
  for (const s of shortNames) assert.ok(keys.includes(s), `expected "${s}" in ${keys.join(',')}`);
  for (const c of canonicalEchoes) assert.ok(!keys.includes(c), `legacy duplicate key leaked: "${c}"`);
}

test('editable list rows contain no canonical duplicate fields', async () => {
  const item = await api(port, 'POST', '/inventory', {
    category: 'Motor', description: 'Motor A', brand: 'Acme', location: 'Lab',
    total_quantity: 5, serviceable_quantity: 5, repair_quantity: 0, replace_quantity: 0,
  }, token);
  const itemId = item.body.id;
  await api(port, 'POST', '/core-sets', {
    description: 'Kit A', brand: 'Acme', location: 'Lab',
    components: [{ name: 'Wheel', category: 'Accessory' }],
  }, token);
  await api(port, 'POST', '/loans', {
    property_number: itemId, borrower_name: 'Juan', borrower_contact: '09171234567',
    quantity: 1, purpose: 'Class',
  }, token);
  await api(port, 'POST', '/incidents', {
    property_number: itemId, equipment_description: 'Motor A', category: 'Motor',
    quantity: 1, incident_type: 'Power Failure', reported_by_name: 'Ana', location: 'Lab',
  }, token);
  await api(port, 'POST', '/repairs', {
    property_number: itemId, equipment_description: 'Motor A', category: 'Motor',
    quantity: 1, technician_name: 'Bob',
  }, token);
  await api(port, 'POST', '/replacements', {
    property_number: itemId, equipment_description: 'Motor A', category: 'Motor',
    quantity: 1, reason: 'Other', requested_by_name: 'Ana',
  }, token);

  let r = await api(port, 'GET', '/inventory', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'category', 'desc', 'brand', 'serial', 'kit', 'total', 'serviceable', 'repair', 'replace', 'loc', 'status', 'personAccountable', 'acquisitionDate', 'notes'],
    ['description', 'serial_number', 'kit_reference', 'total_quantity', 'serviceable_quantity', 'repair_quantity', 'replace_quantity', 'location', 'accountable_person_name', 'acquisition_date']);

  r = await api(port, 'GET', '/core-sets', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'category', 'desc', 'brand', 'loc', 'status', 'completionStatus', 'personAccountable', 'acquisitionDate', 'notes', 'components'],
    ['description', 'location', 'completion_status', 'accountable_person_name', 'acquisition_date']);
  assertNoDup(r.body[0].components[0],
    ['id', 'core_set_id', 'name', 'category', 'serial', 'condition', 'status', 'personAccountable', 'acquisitionDate', 'notes'],
    ['serial_number', 'accountable_person_name', 'acquisition_date']);

  r = await api(port, 'GET', '/loans', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'item', 'prop', 'borrower', 'contact', 'qty', 'purpose', 'date', 'due', 'status', 'returnDate', 'condition', 'notes'],
    ['item_name', 'property_number', 'borrower_name', 'borrower_contact', 'quantity', 'borrow_date', 'due_date', 'return_date', 'return_condition']);

  r = await api(port, 'GET', '/incidents', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'date', 'desc', 'prop', 'cat', 'qty', 'cond', 'type', 'loc', 'status', 'notes', 'reportedBy'],
    ['equipment_description', 'property_number', 'category', 'quantity', 'condition', 'incident_type', 'location', 'reported_by_name', 'reported_date', 'resolved_date', 'resolution_notes']);

  r = await api(port, 'GET', '/repairs', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'date', 'desc', 'prop', 'cat', 'qty', 'technician', 'priority', 'status', 'estimatedReturn', 'notes', 'incidentId'],
    ['equipment_description', 'property_number', 'category', 'quantity', 'technician_name', 'estimated_return', 'completed_date', 'filed_date', 'completedDate']);

  r = await api(port, 'GET', '/replacements', undefined, token);
  assertNoDup(r.body[0],
    ['id', 'date', 'desc', 'prop', 'cat', 'qty', 'reason', 'status', 'requestedBy', 'notes', 'incidentId'],
    ['equipment_description', 'property_number', 'category', 'quantity', 'requested_by_name', 'filed_date', 'approved_by_id']);
});
