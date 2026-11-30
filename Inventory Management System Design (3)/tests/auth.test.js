import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port;
before(async () => { ({ server, port } = await startServer()); });
after(() => closeServer(server));

test('rejects requests without a token', async () => {
  const r = await api(port, 'GET', '/inventory');
  assert.equal(r.status, 401);
});

test('login succeeds with the seeded account and returns a token', async () => {
  const r = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'admin123' });
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal(r.body.user.email, 'admin@felta.com');
});

test('login fails with a wrong password', async () => {
  const r = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'wrong' });
  assert.equal(r.status, 401);
});

test('change-password flow: new password works, old one is rejected', async () => {
  const token = await loginToken(port);
  const changed = await api(port, 'PUT', '/auth/password', { current_password: 'admin123', new_password: 'newsecret1' }, token);
  assert.equal(changed.status, 200);

  const oldLogin = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'admin123' });
  assert.equal(oldLogin.status, 401);
  const newLogin = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'newsecret1' });
  assert.equal(newLogin.status, 200);

  // restore for any other tests in this process
  await api(port, 'PUT', '/auth/password', { current_password: 'newsecret1', new_password: 'admin123' }, newLogin.body.token);
  const check = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'admin123' });
  assert.equal(check.status, 200);
});
