import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

async function uploadSet(name = 'Spikeprime.pdf') {
  const pdf = Buffer.from('%PDF-1.4\n%minimal test document\n%%EOF');
  const res = await fetch(`http://127.0.0.1:${port}/api/sets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/pdf',
      'x-file-name': name,
      authorization: `Bearer ${token}`,
    },
    body: pdf,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

test('a set PDF can be uploaded, reviewed and read back', async () => {
  const uploaded = await uploadSet();
  assert.equal(uploaded.status, 201);
  const id = uploaded.body.set.id;
  assert.equal(uploaded.body.set.sourceFileName, 'Spikeprime.pdf');

  const list = await api(port, 'GET', '/sets', undefined, token);
  assert.equal(list.status, 200);
  assert.ok(list.body.some((s) => s.id === id));

  const parts = [
    { name: 'Cross axle 2m', category: 'Accessory', quantity: 10, sortOrder: 0, included: true, serialNumber: '' },
    { name: 'Large Hub', category: 'Controller Hub', quantity: 1, sortOrder: 1, included: true, serialNumber: '' },
  ];
  const saved = await api(port, 'PUT', `/sets/${id}/parts`, { parts }, token);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.parts.length, 2);

  const detail = await api(port, 'GET', `/sets/${id}`, undefined, token);
  assert.equal(detail.body.parts.length, 2);
  assert.equal(detail.body.parts[0].quantity, 10);
  assert.equal(detail.body.set.extractionStatus, 'reviewed');
});

test('coreset creation uses the parts list; set deletion is blocked until coresets are gone', async () => {
  const uploaded = await uploadSet('EV3.pdf');
  const id = uploaded.body.set.id;
  await api(port, 'PUT', `/sets/${id}/parts`, {
    parts: [{ name: 'EV3 Brick', category: 'Controller Hub', quantity: 1, sortOrder: 0, included: true }],
  }, token);

  const created = await api(port, 'POST', `/sets/${id}/coresets`, {
    description: 'EV3 Kit 1', location: 'Lab', components: [{ name: 'EV3 Brick', category: 'Controller Hub' }],
  }, token);
  assert.equal(created.status, 201);
  assert.match(created.body.coreset.id, /^CS-\d+$/);
  assert.equal(created.body.coreset.components.length, 1);

  const blocked = await api(port, 'DELETE', `/sets/${id}`, undefined, token);
  assert.equal(blocked.status, 409);

  const detail = await api(port, 'GET', `/sets/${id}`, undefined, token);
  assert.equal(detail.body.coresets.length, 1);

  const edited = await api(port, 'PUT', `/sets/${id}/coresets/${created.body.coreset.id}`,
    { description: 'EV3 Kit 1 revised', location: 'Cabinet 2' }, token);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.coreset.desc, 'EV3 Kit 1 revised');

  const removedCs = await api(port, 'DELETE', `/sets/${id}/coresets/${created.body.coreset.id}`, undefined, token);
  assert.equal(removedCs.status, 200);

  const removedSet = await api(port, 'DELETE', `/sets/${id}`, undefined, token);
  assert.equal(removedSet.status, 200);
  const after = await api(port, 'GET', `/sets/${id}`, undefined, token);
  assert.equal(after.status, 404);
});

test('missing set parts are reported and can be added to a coreset', async () => {
  const uploaded = await uploadSet('Missing.pdf');
  const id = uploaded.body.set.id;
  const saved = await api(port, 'PUT', `/sets/${id}/parts`, {
    parts: [
      { name: 'Motor', category: 'Motor', quantity: 1, sortOrder: 0, included: true },
      { name: 'Sensor', category: 'Sensor', quantity: 2, sortOrder: 1, included: true, serialNumber: 'S-1' },
    ],
  }, token);
  assert.equal(saved.status, 200);

  const created = await api(port, 'POST', `/sets/${id}/coresets`, {
    description: 'Short kit', location: 'Lab',
    components: [{ name: 'Motor', category: 'Motor' }],
  }, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.coreset.completionStatus, 'Incomplete');
  assert.equal(created.body.coreset.missingParts.length, 1);
  assert.equal(created.body.coreset.missingParts[0].name, 'Sensor');
  assert.equal(created.body.coreset.missingParts[0].missing, 2);

  const partId = saved.body.parts[1].id;
  const csId = created.body.coreset.id;
  const added = await api(port, 'POST', `/sets/${id}/coresets/${csId}/components`, { partId }, token);
  assert.equal(added.status, 201);
  assert.equal(added.body.coreset.components.length, 2);
  assert.ok(added.body.coreset.components.some((c) => c.name === 'Sensor ×2'));
  assert.equal(added.body.coreset.completionStatus, 'Complete');
  assert.equal(added.body.coreset.missingParts.length, 0);

  const duplicate = await api(port, 'POST', `/sets/${id}/coresets/${csId}/components`, { partId }, token);
  assert.equal(duplicate.status, 409);

  const detail = await api(port, 'GET', `/sets/${id}`, undefined, token);
  assert.equal(detail.body.coresets[0].completionStatus, 'Complete');
});

test('a saved parts list can be edited again and excluded rows are preserved', async () => {
  const uploaded = await uploadSet('Editable.pdf');
  const id = uploaded.body.set.id;
  const first = await api(port, 'PUT', `/sets/${id}/parts`, {
    parts: [
      { name: 'Beam 5m', category: 'Accessory', quantity: 2, sortOrder: 0, included: true, serialNumber: '' },
      { name: 'Motor', category: 'Motor', quantity: 1, sortOrder: 1, included: true, serialNumber: 'M-1' },
    ],
  }, token);
  assert.equal(first.status, 200);

  const revised = await api(port, 'PUT', `/sets/${id}/parts`, {
    parts: [
      { ...first.body.parts[0], name: 'Beam 7m', quantity: 5 },
      { ...first.body.parts[1], included: false },
      { name: 'Colour Sensor', category: 'Sensor', quantity: 1, sortOrder: 2, included: true, serialNumber: 'S-9' },
    ],
  }, token);
  assert.equal(revised.status, 200);
  assert.deepEqual(revised.body.parts.map((p) => p.name), ['Beam 7m', 'Motor', 'Colour Sensor']);
  assert.equal(revised.body.parts[0].quantity, 5);
  assert.equal(revised.body.parts[1].included, false);
  assert.equal(revised.body.parts[2].serialNumber, 'S-9');

  const detail = await api(port, 'GET', `/sets/${id}`, undefined, token);
  assert.equal(detail.body.parts.length, 3);
  assert.equal(detail.body.set.extractionStatus, 'reviewed');

  const list = await api(port, 'GET', '/sets', undefined, token);
  const entry = list.body.find((s) => s.id === id);
  assert.equal(entry.partCount, 2);

  await api(port, 'DELETE', `/sets/${id}`, undefined, token);
});

test('a set can be created by hand without a PDF and then renamed', async () => {
  const created = await api(port, 'POST', '/sets', { name: '  Motor Truck Kit  ', brand: 'Felta' }, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.set.name, 'Motor Truck Kit');
  assert.equal(created.body.set.brand, 'Felta');
  assert.equal(created.body.set.sourceFileName, '');
  assert.equal(created.body.set.extractionStatus, 'draft');

  const saved = await api(port, 'PUT', `/sets/${created.body.set.id}/parts`, {
    parts: [{ name: 'Drive motor', category: 'Motor', quantity: 2, sortOrder: 0, included: true, serialNumber: '' }],
  }, token);
  assert.equal(saved.status, 200);

  const detail = await api(port, 'GET', `/sets/${created.body.set.id}`, undefined, token);
  assert.equal(detail.body.parts.length, 1);
  assert.equal(detail.body.parts[0].quantity, 2);
  assert.equal(detail.body.set.extractionStatus, 'reviewed');

  const list = await api(port, 'GET', '/sets', undefined, token);
  const entry = list.body.find((s) => s.id === created.body.set.id);
  assert.equal(entry.name, 'Motor Truck Kit');
  assert.equal(entry.partCount, 1);

  const renamed = await api(port, 'PUT', `/sets/${created.body.set.id}`, { name: ' Motor Truck Kit v2 ' }, token);
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.set.name, 'Motor Truck Kit v2');

  const blank = await api(port, 'PUT', `/sets/${created.body.set.id}`, { name: '   ' }, token);
  assert.equal(blank.status, 400);

  const audit = await api(port, 'GET', `/audit-logs?search=${encodeURIComponent(created.body.set.id)}`, undefined, token);
  assert.ok(audit.body.some((entry) => entry.action === 'Created set'));
  assert.ok(audit.body.some((entry) => entry.action === 'Renamed set'));

  await api(port, 'DELETE', `/sets/${created.body.set.id}`, undefined, token);
});

test('duplicate set names are rejected when creating or renaming', async () => {
  const first = await api(port, 'POST', '/sets', { name: 'Duplicate Kit' }, token);
  assert.equal(first.status, 201);

  const second = await api(port, 'POST', '/sets', { name: ' duplicate kit ' }, token);
  assert.equal(second.status, 409);

  const other = await api(port, 'POST', '/sets', { name: 'Other Kit' }, token);
  assert.equal(other.status, 201);

  const clash = await api(port, 'PUT', `/sets/${first.body.set.id}`, { name: 'Other Kit' }, token);
  assert.equal(clash.status, 409);

  const keepOwn = await api(port, 'PUT', `/sets/${first.body.set.id}`, { name: 'DUPLICATE KIT' }, token);
  assert.equal(keepOwn.status, 200);

  await api(port, 'DELETE', `/sets/${first.body.set.id}`, undefined, token);
  await api(port, 'DELETE', `/sets/${other.body.set.id}`, undefined, token);
});

test('a non-PDF upload is rejected', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/sets?name=notes.txt`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', authorization: `Bearer ${token}` },
    body: 'not a pdf',
  });
  assert.equal(res.status, 400);
});

test('dashboard summary reports the new workflow counts', async () => {
  const uploaded = await uploadSet('Counted.pdf');
  const summary = await api(port, 'GET', '/dashboard/summary', undefined, token);
  assert.equal(summary.status, 200);
  assert.ok(summary.body.sets >= 2);
  assert.equal(typeof summary.body.coresets, 'number');
  assert.equal(typeof summary.body.borrowed, 'number');
  await api(port, 'DELETE', `/sets/${uploaded.body.set.id}`, undefined, token);
});
