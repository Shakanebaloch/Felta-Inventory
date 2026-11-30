// server/backup-routes.js
// HTTP routes under /api/backups. (Every one of them needs a signed-in user: app.js checks that first.)
//
//   GET    /backups                    list backups + where they are kept
//   POST   /backups                    create a backup now
//   POST   /backups/import             add a backup file from elsewhere (raw file as the request body)
//   POST   /backups/open-folder        show the backups folder in Explorer
//   GET    /backups/:name/preview      what a backup contains, and whether it can be restored
//   GET    /backups/:name/download     download a backup file
//   POST   /backups/:name/restore      replace the live data with it (body: { confirm: true })
//   DELETE /backups/:name              delete it
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getDb, DB_PATH } from './db.js';
import { HttpError } from './errors.js';
import { logAudit } from './audit.js';
import { openFolder } from './open-browser.js';
import {
  BACKUP_DIR,
  listBackups,
  createBackup,
  deleteBackup,
  backupPath,
  inspectBackup,
  importBackupFile,
  restoreBackup,
  summarize,
  pruneBackups,
} from './backup.js';

// A real database is a few MB; this only stops a runaway upload from filling the disk
const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;

/** Stream the request body into a temporary file inside the backups folder, refusing anything over the limit. */
async function receiveUpload(req) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, 'That file is too large to be a Felta backup.');
  }
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const temp = path.join(BACKUP_DIR, `.upload-${crypto.randomUUID()}.partial`);

  let received = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, done) {
      received += chunk.length;
      if (received > MAX_UPLOAD_BYTES) return done(new HttpError(413, 'That file is too large to be a Felta backup.'));
      done(null, chunk);
    },
  });

  try {
    await pipeline(req, limiter, fs.createWriteStream(temp));
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
  if (received === 0) {
    fs.rmSync(temp, { force: true });
    throw new HttpError(400, 'No file was received.');
  }
  return temp;
}

/** Returns true if the request was a backup route and has been answered. */
export async function handleBackupRequest({ req, res, pathname, method, userName, sendJson, parseBody }) {
  const parts = pathname.split('/').filter(Boolean); // ['backups', ...]
  if (parts[0] !== 'backups') return false;
  const [, second, third] = parts;

  // /backups
  if (parts.length === 1) {
    if (method === 'GET') {
      const db = getDb();
      const live = summarize(db);
      sendJson(res, 200, {
        directory: BACKUP_DIR,
        databaseFile: DB_PATH,
        hasData: live.items + live.coreSets + live.loansTotal > 0,
        backups: listBackups(),
      });
      return true;
    }
    if (method === 'POST') {
      const made = createBackup('manual');
      pruneBackups();
      logAudit('Account', 'Backup created', made.name, '-', 'Success', `A backup was saved as ${made.name}.`, null, null, userName);
      sendJson(res, 201, { success: true, backup: made });
      return true;
    }
    throw new HttpError(405, 'Method not allowed.');
  }

  // /backups/import and /backups/open-folder
  if (parts.length === 2 && second === 'import' && method === 'POST') {
    const temp = await receiveUpload(req);
    const { backup, summary } = importBackupFile(temp);
    logAudit('Account', 'Backup imported', backup.name, '-', 'Success', `A backup file was added as ${backup.name}.`, null, null, userName);
    sendJson(res, 201, { success: true, backup, summary });
    return true;
  }
  if (parts.length === 2 && second === 'open-folder' && method === 'POST') {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const opened = openFolder(BACKUP_DIR);
    if (opened) logAudit('Account', 'Backup folder opened', BACKUP_DIR, '-', 'Success', 'The backups folder was opened.', null, null, userName);
    sendJson(res, 200, { success: opened, directory: BACKUP_DIR });
    return true;
  }

  // /backups/:name[/action]
  const name = second;
  if (parts.length === 2 && method === 'DELETE') {
    deleteBackup(name);
    logAudit('Account', 'Backup deleted', name, '-', 'Warning', `Backup ${name} was deleted.`, null, null, userName);
    sendJson(res, 200, { success: true });
    return true;
  }

  if (parts.length === 3 && third === 'preview' && method === 'GET') {
    const file = backupPath(name);
    const info = inspectBackup(file);
    sendJson(res, 200, { backup: info, current: summarize(getDb()) });
    return true;
  }

  if (parts.length === 3 && third === 'download' && method === 'GET') {
    const file = backupPath(name);
    const size = fs.statSync(file).size;
    logAudit('Account', 'Backup downloaded', name, '-', 'Success', `Backup ${name} was downloaded.`, null, null, userName);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', size);
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return true;
  }

  if (parts.length === 3 && third === 'restore' && method === 'POST') {
    const body = await parseBody(req);
    if (body.confirm !== true) throw new HttpError(400, 'Restoring replaces all current data. Please confirm to continue.');

    const { safety } = restoreBackup(name);
    // Recorded in the restored data, so the history shows that (and why) it was brought back
    logAudit(
      'Account',
      'Restored backup',
      name,
      '-',
      'Warning',
      `All data was replaced with the contents of ${name}. The data from just before was saved as ${safety}.`,
      null,
      null,
      userName
    );
    sendJson(res, 200, { success: true, restored: name, safetyBackup: safety });
    return true;
  }

  throw new HttpError(404, 'Not found.');
}
