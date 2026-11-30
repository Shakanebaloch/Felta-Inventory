import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

async function makeItem() {
  const r = await api(port, 'POST', '/inventory', {
    category: 'Battery', description: 'Battery', brand: 'Acme', location: 'Lab',
    total_quantity: 10, serviceable_quantity: 10, repair_quantity: 0, replace_quantity: 0,
  }, token);
  assert.equal(r.status, 201);
  return r.body.id;
}

test('an open incident moves units out of serviceable into repair', async () => {
  const id = await makeItem();
  const inc = await api(port, 'POST', '/incidents', {
    property_number: id, equipment_description: 'Battery', category: 'Battery', quantity: 3,
    incident_type: 'Power Failure', condition: 'Defective', reported_by_name: 'Ana', location: 'Lab',
  }, token);
  assert.equal(inc.status, 201);
  const it = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(it.body.serviceable_quantity, 7);
  assert.equal(it.body.repair_quantity, 3);

  // resolving puts the units back once
  const res = await api(port, 'POST', `/incidents/${inc.body.id}/resolve`, {}, token);
  assert.equal(res.status, 200);
  const it2 = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(it2.body.serviceable_quantity, 10);
  assert.equal(it2.body.repair_quantity, 0);

  // resolving again is a conflict, no double restock
  const again = await api(port, 'POST', `/incidents/${inc.body.id}/resolve`, {}, token);
  assert.equal(again.status, 409);
  const it3 = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(it3.body.serviceable_quantity, 10);
});
