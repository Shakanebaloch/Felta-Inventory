// server/index.js
// Standalone production HTTP server for Felta Inventory Management System
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './app.js';
import { getDb } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_PATH = path.resolve(__dirname, '../dist');
const PORT = parseInt(process.env.PORT || '3001', 10);
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Initialize DB on server start
const db = getDb();
console.log('✅ SQLite Database connected with WAL mode and Foreign Keys enforced.');

const server = http.createServer(async (req, res) => {
  const url = req.url || '/';

  // 1. Route API requests
  if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) {
    return handleApiRequest(req, res);
  }

  // 2. Serve static frontend build if dist/ exists
  if (fs.existsSync(DIST_PATH)) {
    const parsedUrl = new URL(url, `http://${req.headers.host || 'localhost'}`);
    let filePath = path.join(DIST_PATH, parsedUrl.pathname);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (!fs.existsSync(filePath)) {
      // Fallback for SPA routing
      filePath = path.join(DIST_PATH, 'index.html');
    }

    if (fs.existsSync(filePath)) {
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }

  // Fallback 404
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain');
  res.end('Not Found');
});

server.listen(PORT, HOST, () => {
  console.log(`🚀 Felta Inventory Backend Server running at http://${HOST}:${PORT}`);
  console.log(`📡 API Endpoints available at http://${HOST}:${PORT}/api/`);
});

export default server;
