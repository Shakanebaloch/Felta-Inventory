import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

const newItem = (over = {}) => ({
  category: 'Sensor', description: 'Temp sensor', brand: 'Acme', location: 'Shelf A',
  total_quantity: 10, serviceable_quantity: 8, repair_quantity: 1, replace_quantity: 1, ...over,
});

test('create, read, list, update, delete an item', async () => {
  const created = await api(port, 'POST', '/inventory', newItem(), token);
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.ok(id);

  const got = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(got.status, 200);
  assert.equal(got.body.description, 'Temp sensor');

  const list = await api(port, 'GET', '/inventory', undefined, token);
  assert.equal(list.status, 200);
  assert.ok(list.body.some((i) => i.id === id));

  const updated = await api(port, 'PUT', `/inventory/${id}`, { location: 'Shelf B' }, token);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.item.location, 'Shelf B');

  const del = await api(port, 'DELETE', `/inventory/${id}`, undefined, token);
  assert.equal(del.status, 200);
});

test('rejects a total that does not equal serviceable+repair+replace', async () => {
  const r = await api(port, 'POST', '/inventory', newItem({ total_quantity: 99 }), token);
  assert.equal(r.status, 400);
});

test('rejects an invalid category', async () => {
  const r = await api(port, 'POST', '/inventory', newItem({ category: 'Rocket Launcher' }), token);
  assert.equal(r.status, 400);
});
