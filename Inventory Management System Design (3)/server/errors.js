// server/errors.js
// Errors that carry an HTTP status so route code can fail fast with a clear message.

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

/** Translate low-level SQLite constraint failures into friendly client errors (or null if unrelated). */
export function describeDbError(err) {
  const msg = String((err && err.message) || '');
  if (msg.startsWith('UNIQUE constraint failed')) {
    return { status: 409, error: 'A record with this ID already exists.' };
  }
  if (msg.startsWith('FOREIGN KEY constraint failed')) {
    return { status: 400, error: 'This record refers to something that does not exist, or is still in use.' };
  }
  if (msg.startsWith('CHECK constraint failed')) {
    return { status: 400, error: 'One of the values is not allowed.' };
  }
  if (msg.startsWith('NOT NULL constraint failed')) {
    return { status: 400, error: 'A required field is missing.' };
  }
  return null;
}
