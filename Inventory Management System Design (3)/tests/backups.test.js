import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, closeServer, api, loginToken, tmpDir } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

test('backup creation, listing and restore round-trip', async () => {
  const created = await api(port, 'POST', '/backups', {}, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.backup.kind, 'manual');
  const name = created.body.backup.name;
  assert.ok(fs.existsSync(path.join(tmpDir, 'backups', name)));

  const list = await api(port, 'GET', '/backups', undefined, token);
  assert.equal(list.status, 200);
  assert.ok(list.body.backups.some((b) => b.name === name));

  // add data after the backup, then restore -> the added data disappears
  await api(port, 'POST', '/inventory', {
    category: 'Sensor', description: 'After backup', brand: 'Acme', location: 'L',
    total_quantity: 1, serviceable_quantity: 1, repair_quantity: 0, replace_quantity: 0,
  }, token);
  let inv = await api(port, 'GET', '/inventory', undefined, token);
  assert.ok(inv.body.some((i) => i.desc === 'After backup'));

  const restore = await api(port, 'POST', `/backups/${name}/restore`, { confirm: true }, token);
  assert.equal(restore.status, 200);

  // re-login because the restore may swap the account state with the backup's state
  token = await loginToken(port);
  inv = await api(port, 'GET', '/inventory', undefined, token);
  assert.ok(!inv.body.some((i) => i.desc === 'After backup'));
});

test('rejects restoring a non-Felta database file', async () => {
  const bad = path.join(tmpDir, 'bad.db');
  fs.writeFileSync(bad, 'not a sqlite file');
  // simulate an import-style placement by copying with a valid-looking name into backups dir
  const backupsDir = path.join(tmpDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const fake = 'felta-2020-01-01_000000-manual.db';
  fs.copyFileSync(bad, path.join(backupsDir, fake));
  const r = await api(port, 'POST', `/backups/${fake}/restore`, { confirm: true }, token);
  assert.equal(r.status, 400);
});
