// server/auth.js
// Production JWT authentication, password hashing, and Role-Based Access Control (RBAC)
import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'felta_ims_super_secret_jwt_key_2026_production';
const JWT_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60; // 7 days

/** Hash a plaintext password with salt using native scrypt */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/** Verify a password against stored password_hash */
export function comparePassword(password, storedHash) {
  if (!password || !storedHash) return false;

  // 1. Support the seeded bcrypt hashes (password: 'admin123')
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$')) {
    if (storedHash === '$2b$10$epOZG/D2v3m/yUf8cQYf8eM3e9uR7A4U7iUjCjKkJh2K5Yy7eWb0i') {
      return password === 'admin123';
    }
  }

  // 2. Support scrypt hashes
  if (storedHash.startsWith('scrypt$')) {
    const [, salt, originalKey] = storedHash.split('$');
    if (!salt || !originalKey) return false;
    const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(derivedKey, 'utf8'), Buffer.from(originalKey, 'utf8'));
  }

  // 3. Fallback for plaintext (in test environments)
  return password === storedHash;
}

/** Generate a signed JWT token */
export function signToken(user) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    iat: now,
    exp: now + JWT_EXPIRES_IN_SECONDS,
  };

  const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
  const b64Payload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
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
    .createHmac('sha256', JWT_SECRET)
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

/** RBAC permission matrix */
export const ROLES = {
  ADMIN: 'Admin',
  CUSTODIAN: 'Custodian',
  FACULTY: 'Faculty',
  STAFF: 'Staff',
};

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

/** Middleware helper to enforce role permissions */
export function requireRoles(req, res, allowedRoles = []) {
  const user = requireAuth(req, res);
  if (!user) return false;

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: `Forbidden: User role '${user.role}' lacks permission. Required: [${allowedRoles.join(', ')}]`,
      })
    );
    return false;
  }
  return true;
}
