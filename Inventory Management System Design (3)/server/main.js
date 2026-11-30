// server/main.js
// The standalone Felta Inventory server: serves the built app (dist/) and the API from one address.
//
// Settings (environment variables, all optional):
//   PORT                 port to listen on                                    (default 3001)
//   HOST                 address to listen on                                 (default 127.0.0.1)
//                        127.0.0.1 = reachable from THIS computer only. Anything else exposes the sign-in
//                        page to other machines on the network.
//   FELTA_OPEN_BROWSER   set to 1 to open the app in the default browser once it is ready (the launcher does)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './app.js';
import { getDb, closeDb, DB_PATH } from './db.js';
import { openBrowser } from './open-browser.js';
import { startAutoBackup, BACKUP_DIR } from './backup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_PATH = path.resolve(__dirname, '../dist');
const PORT = Number.parseInt(process.env.PORT || '3001', 10);
const HOST = process.env.HOST || '127.0.0.1';
const APP_URL = `http://127.0.0.1:${PORT}`;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`❌ "${process.env.PORT}" is not a valid port number (use a number from 1 to 65535).`);
  process.exit(1);
}

// ─── Who may talk to the server ────────────────────────────────────────────────

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const loopbackOnly = LOOPBACK_HOSTS.has(HOST);
const ALLOWED_HOST_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * While the server is private to this computer, only accept requests addressed to this computer
 * (localhost / 127.0.0.1). That blocks "DNS rebinding", where a website tricks the browser into sending
 * requests to a local server under the website's own name.
 */
function hostAllowed(hostHeader) {
  if (!loopbackOnly) return true;
  if (!hostHeader) return false;
  const name = hostHeader.startsWith('[')
    ? hostHeader.slice(0, hostHeader.indexOf(']') + 1) // [::1]:3001 -> [::1]
    : hostHeader.split(':')[0];
  return ALLOWED_HOST_NAMES.has(name.toLowerCase());
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); // never let the browser guess a file's type
  res.setHeader('X-Frame-Options', 'DENY'); // the app can't be embedded in another site
  res.setHeader('Referrer-Policy', 'no-referrer');
}

// ─── Static files (the built app) ──────────────────────────────────────────────

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function sendText(res, status, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text);
}

function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendText(res, 405, 'Method Not Allowed');
  }

  const indexFile = path.join(DIST_PATH, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return sendText(res, 503, 'Felta Inventory has not been built yet. Run "npm run build" once, then start it again.');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    return sendText(res, 400, 'Bad Request');
  }
  if (pathname.includes('\0')) return sendText(res, 400, 'Bad Request');

  // Resolve inside dist/ and refuse anything that climbs out of it
  let filePath = path.resolve(DIST_PATH, '.' + pathname);
  if (filePath !== DIST_PATH && !filePath.startsWith(DIST_PATH + path.sep)) {
    return sendText(res, 403, 'Forbidden');
  }

  let stat = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
  if (stat && stat.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    stat = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
  }

  if (!stat) {
    // A missing page (/inventory, /loans...) is the single-page app's business, so it gets the app.
    // A missing file (a .js/.css/.png that doesn't exist) is a genuine 404.
    if (path.extname(pathname)) return sendText(res, 404, 'Not Found');
    filePath = indexFile;
    stat = fs.statSync(indexFile);
  }

  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  // Built assets have a fingerprint in their name so they never change; the page itself must always be re-checked
  res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');

  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) sendText(res, 500, 'Could not read the file');
    else res.destroy();
  });
  stream.pipe(res);
}

// ─── Server ────────────────────────────────────────────────────────────────────

try {
  getDb(); // open (and on first run, create) the database now, so a problem shows up immediately
} catch (err) {
  console.error('');
  console.error('❌ Could not open the database:');
  console.error(`   ${err.message}`);
  console.error(`   File: ${DB_PATH}`);
  console.error('');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  setSecurityHeaders(res);

  if (!hostAllowed(req.headers.host)) {
    return sendText(res, 403, 'Forbidden: this server only answers to localhost.');
  }

  const url = req.url || '/';
  if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) {
    handleApiRequest(req, res).catch((err) => {
      console.error('Unhandled API error:', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
      } else {
        res.destroy();
      }
    });
    return;
  }

  serveStatic(req, res);
});

/** Is the thing already listening on our port another copy of Felta? */
function isFeltaRunning() {
  return new Promise((resolve) => {
    const probe = http.get({ host: '127.0.0.1', port: PORT, path: '/api/health', timeout: 2000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body).app === 'felta-inventory');
        } catch {
          resolve(false);
        }
      });
    });
    probe.on('timeout', () => probe.destroy());
    probe.on('error', () => resolve(false));
  });
}

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    if (await isFeltaRunning()) {
      // Double-clicked the launcher twice: just bring the running copy to the front instead of failing
      console.log(`✅ Felta Inventory is already running at ${APP_URL}`);
      if (process.env.FELTA_OPEN_BROWSER === '1') openBrowser(APP_URL);
      closeDb();
      process.exit(0);
    }
    console.error('');
    console.error(`❌ Port ${PORT} is being used by another program.`);
    console.error(`   Close that program, or start Felta on a different port (for example: set PORT=3002).`);
    console.error('');
  } else if (err.code === 'EACCES') {
    console.error(`❌ Not allowed to use port ${PORT}. Try a different port (set PORT=3002).`);
  } else {
    console.error('❌ Server error:', err);
  }
  closeDb();
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('✅ Felta Inventory is running');
  console.log(`   Open it at:  ${APP_URL}`);
  console.log(`   Your data:   ${DB_PATH}`);
  console.log(`   Backups:     ${BACKUP_DIR}`);
  if (!loopbackOnly) {
    console.log('');
    console.log(`⚠️  HOST=${HOST}: other computers on your network can reach the sign-in page.`);
    console.log('   Remove the HOST setting to keep Felta private to this computer.');
  }
  console.log('');
  console.log('   Keep this window open while you work. Close it (or press Ctrl+C) to stop Felta.');
  console.log('');

  if (process.env.FELTA_OPEN_BROWSER === '1') openBrowser(APP_URL);

  startAutoBackup(); // saves a backup now if something changed since the last one, then keeps checking
});

// ─── Clean shutdown ────────────────────────────────────────────────────────────

let shuttingDown = false;
function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nStopping Felta Inventory (${reason})...`);

  const finish = () => {
    closeDb(); // merge the write-ahead log into the database file
    process.exit(0);
  };
  server.close(finish);
  server.closeAllConnections?.();
  setTimeout(finish, 3000).unref(); // don't hang if something refuses to close
}

// SIGHUP is what Windows sends when the console window is closed
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => shutdown(signal));
}

export default server;
