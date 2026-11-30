// Shared test setup. MUST be imported before any server module, because it points
// the database and backups at a throwaway temp directory.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'felta-test-'));
process.env.FELTA_DB_PATH = path.join(tmp, 'test.db');
process.env.FELTA_BACKUP_DIR = path.join(tmp, 'backups');
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.FELTA_LOGIN_MAX_FAILURES = '1000';

const { handleApiRequest } = await import('../server/app.js');

export function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      handleApiRequest(req, res).catch((err) => {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(err) }));
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

export async function api(port, method, p, body, token) {
  const res = await fetch(`http://127.0.0.1:${port}/api${p}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export async function loginToken(port) {
  const r = await api(port, 'POST', '/auth/login', { email: 'admin@felta.com', password: 'admin123' });
  if (r.status !== 200 || !r.body?.token) throw new Error('login failed: ' + JSON.stringify(r.body));
  return r.body.token;
}

export function closeServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

export const tmpDir = tmp;
