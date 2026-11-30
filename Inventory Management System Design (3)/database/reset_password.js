// database/reset_password.js
// Recovery tool for a forgotten password. Run it on the machine that holds the database:
//
//   npm run db:reset-password
//
// The new password is read from the FELTA_ADMIN_PASSWORD environment variable, or typed
// at a hidden prompt (twice). It is deliberately NOT accepted as a command-line argument,
// because arguments end up in the shell history.
//
// If more than one account exists, set FELTA_ADMIN_EMAIL to choose which one to reset.
// Being able to run this script already requires access to the machine and the data file,
// so it is the recovery factor for this single-user, offline system.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import { getDb, nowIso } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { logAudit } from '../server/audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, 'felta_inventory.db');
const MIN_PASSWORD_LENGTH = 6;

function fail(message) {
  console.error(`\n❌ ${message}`);
  process.exit(1);
}

/** Ask a question without echoing what the user types. */
function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (text) => {
      if (!muted) process.stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true; // the prompt text has been written; hide everything typed after it
  });
}

async function readNewPassword() {
  if (process.env.FELTA_ADMIN_PASSWORD) return process.env.FELTA_ADMIN_PASSWORD;

  if (!process.stdin.isTTY) {
    fail('No terminal available. Set FELTA_ADMIN_PASSWORD or run this from an interactive terminal.');
  }

  const first = await promptHidden('New password: ');
  const second = await promptHidden('Confirm new password: ');
  if (first !== second) fail('Passwords do not match. Nothing was changed.');
  return first;
}

if (!fs.existsSync(DB_PATH)) {
  fail(`Database not found at ${DB_PATH}. Run "npm run db:init" first.`);
}

const db = getDb();
const email = process.env.FELTA_ADMIN_EMAIL;
const users = email
  ? db.prepare('SELECT id, full_name, email FROM users WHERE email = ?').all(email)
  : db.prepare('SELECT id, full_name, email FROM users ORDER BY created_at ASC').all();

if (users.length === 0) {
  fail(email ? `No account found for ${email}.` : 'No account exists. Run "npm run db:init" first.');
}
if (users.length > 1) {
  fail(`Found ${users.length} accounts. Set FELTA_ADMIN_EMAIL to choose which one to reset.`);
}

const user = users[0];
const newPassword = await readNewPassword();

if (newPassword.length < MIN_PASSWORD_LENGTH) {
  fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long. Nothing was changed.`);
}

db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
  hashPassword(newPassword),
  nowIso(),
  user.id
);
logAudit('Account', 'Password reset (CLI)', user.email, user.id, 'Warning', 'Password was reset from the command line.', null, null, 'System');

console.log(`\n✅ Password updated for ${user.email}. You can now sign in with the new password.`);
