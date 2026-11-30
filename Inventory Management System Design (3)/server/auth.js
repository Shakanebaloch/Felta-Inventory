// server/auth.js
// Single-user JWT authentication and password hashing
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Where the auto-generated signing secret is stored (gitignored, next to the database)
const SECRET_PATH = path.resolve(__dirname, '../database/.jwt_secret');
const MIN_SECRET_LENGTH = 32;
const JWT_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60; // 7 days

/** Password the account ships with. The UI nags the operator until it is changed. */
export const DEFAULT_PASSWORD = 'admin123';

let cachedSecret = null;

/**
 * Resolve the JWT signing secret. Order of precedence:
 *   1. JWT_SECRET environment variable (must be >= 32 chars)
 *   2. database/.jwt_secret file
 *   3. a freshly generated random secret, persisted to that file
 * There is deliberately no hard-coded fallback.
 */
function getJwtSecret() {
  if (cachedSecret) return cachedSecret;

  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv) {
    if (fromEnv.length < MIN_SECRET_LENGTH) {
      throw new Error(`JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters long`);
    }
    cachedSecret = fromEnv;
    return cachedSecret;
  }

  const readExisting = () => {
    try {
      const stored = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      return stored.length >= MIN_SECRET_LENGTH ? stored : null;
    } catch {
      return null;
    }
  };

  cachedSecret = readExisting();
  if (cachedSecret) return cachedSecret;

  const generated = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(path.dirname(SECRET_PATH), { recursive: true });
  try {
    // 'wx' fails if another process created the file first; then we use theirs.
    fs.writeFileSync(SECRET_PATH, generated, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    cachedSecret = generated;
  } catch {
    cachedSecret = readExisting();
    if (!cachedSecret) throw new Error(`Could not create or read JWT secret at ${SECRET_PATH}`);
  }
  return cachedSecret;
}

/** Hash a plaintext password with salt using native scrypt */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/** Verify a password against a stored scrypt password_hash */
export function comparePassword(password, storedHash) {
  if (typeof password !== 'string' || !password || typeof storedHash !== 'string') return false;

  const [scheme, salt, originalKey] = storedHash.split('$');
  if (scheme !== 'scrypt' || !salt || !originalKey) return false;

  const expected = Buffer.from(originalKey, 'hex');
  if (expected.length === 0) return false;

  const derived = crypto.scryptSync(password, salt, expected.length);
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

/** Generate a signed JWT token */
export function signToken(user) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    iat: now,
    exp: now + JWT_EXPIRES_IN_SECONDS,
  };

  const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
  const b64Payload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${b64Header}.${b64Payload}`)
    .digest('base64url');

  return `${b64Header}.${b64Payload}.${signature}`;
}

/** Verify and decode a JWT token */
export function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('No token provided');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [b64Header, b64Payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${b64Header}.${b64Payload}`)
    .digest('base64url');

  // Constant-time comparison
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(Buffer.from(b64Payload, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);

  if (payload.exp && payload.exp < now) {
    throw new Error('Token has expired');
  }

  return payload;
}

/** Extract user info from HTTP request Authorization header */
export function extractAuthUser(req) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (!authHeader || typeof authHeader !== 'string') return null;

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  try {
    return verifyToken(match[1]);
  } catch {
    return null;
  }
}

/** Middleware helper to enforce authentication */
export function requireAuth(req, res) {
  const user = extractAuthUser(req);
  if (!user) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Unauthorized: Valid JWT Bearer token required' }));
    return null;
  }
  req.user = user;
  return user;
}
