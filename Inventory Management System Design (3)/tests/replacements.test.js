import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

const mkItem = (over = {}) => ({
  category: 'Accessory', description: 'Dup unit', brand: 'Acme', location: 'Shelf A',
  total_quantity: 10, serviceable_quantity: 10, repair_quantity: 0, replace_quantity: 0, ...over,
});

async function stockOf(id) {
  const r = await api(port, 'GET', '/inventory', undefined, token);
  return r.body.find((i) => i.id === id);
}

test('a standalone replacement returns units to serviceable when completed', async () => {
  const item = await api(port, 'POST', '/inventory', mkItem(), token);
  const id = item.body.id;

  const created = await api(port, 'POST', '/replacements', {
    property_number: id, equipment_description: 'Dup unit', category: 'Accessory',
    quantity: 3, reason: 'Other', requested_by_name: 'Ana',
  }, token);
  assert.equal(created.status, 201);
  const rplId = created.body.id;
  assert.equal(created.body.replacement.status, 'Waiting for Replacement');

  // While waiting, the units sit in the replace bucket, not serviceable
  let row = await stockOf(id);
  assert.equal(row.serviceable, 7);
  assert.equal(row.replace, 3);

  const done = await api(port, 'POST', `/replacements/${rplId}/complete`, {}, token);
  assert.equal(done.status, 200);
  assert.equal(done.body.replacement.status, 'Completed');

  // Completing releases them back to serviceable
  row = await stockOf(id);
  assert.equal(row.serviceable, 10);
  assert.equal(row.replace, 0);
  assert.equal(row.total, 10);

  // Completing a second time is a conflict
  const again = await api(port, 'POST', `/replacements/${rplId}/complete`, {}, token);
  assert.equal(again.status, 409);
});

test('an incident-linked replacement resolves the incident and frees its units', async () => {
  const item = await api(port, 'POST', '/inventory', mkItem(), token);
  const id = item.body.id;

  const inc = await api(port, 'POST', '/incidents', {
    property_number: id, equipment_description: 'Dup unit', category: 'Accessory',
    quantity: 2, incident_type: 'Other', reported_by_name: 'Ana', location: 'Shelf A',
  }, token);
  assert.equal(inc.status, 201);

  // The incident holds its units while open (initially the repair bucket)
  let row = await stockOf(id);
  assert.equal(row.serviceable, 8);

  const rpl = await api(port, 'POST', '/replacements', {
    property_number: id, incident_id: inc.body.id, equipment_description: 'Dup unit',
    category: 'Accessory', quantity: 2, reason: 'Beyond Repair', requested_by_name: 'Ana',
  }, token);
  assert.equal(rpl.status, 201);

  // Requesting a replacement flips the incident to For Replacement (units in the replace bucket)
  const incList = await api(port, 'GET', '/incidents', undefined, token);
  assert.equal(incList.body.find((i) => i.id === inc.body.id).status, 'For Replacement');
  row = await stockOf(id);
  assert.equal(row.serviceable, 8);
  assert.equal(row.replace, 2);

  const done = await api(port, 'POST', `/replacements/${rpl.body.id}/complete`, {}, token);
  assert.equal(done.status, 200);

  // Last open work is done -> incident resolves, units return to serviceable
  const incList2 = await api(port, 'GET', '/incidents', undefined, token);
  assert.equal(incList2.body.find((i) => i.id === inc.body.id).status, 'Resolved');
  row = await stockOf(id);
  assert.equal(row.serviceable, 10);
  assert.equal(row.replace, 0);
});

test('the default status is "Waiting for Replacement" and "Approved" is rejected', async () => {
  const item = await api(port, 'POST', '/inventory', mkItem({ description: 'Dup unit 2' }), token);
  const id = item.body.id;

  const r = await api(port, 'POST', '/replacements', {
    property_number: id, equipment_description: 'Dup unit 2', category: 'Accessory',
    quantity: 1, reason: 'Other', requested_by_name: 'Ana', status: 'Approved',
  }, token);
  assert.equal(r.status, 400);

  const ok = await api(port, 'POST', '/replacements', {
    property_number: id, equipment_description: 'Dup unit 2', category: 'Accessory',
    quantity: 1, reason: 'Other', requested_by_name: 'Ana',
  }, token);
  assert.equal(ok.status, 201);
  assert.equal(ok.body.replacement.status, 'Waiting for Replacement');
});
