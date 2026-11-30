// server/index.js
// Entry point for the standalone Felta Inventory server:   node server/index.js
//
// This file only (1) checks that Node.js is new enough, (2) reads the optional settings file (.env), and
// then (3) starts the real server (main.js). It has to be separate because main.js needs the built-in SQLite
// module, and on an older Node.js that import would crash with a confusing message before any check could run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const MIN_NODE = { major: 22, minor: 13 };

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < MIN_NODE.major || (major === MIN_NODE.major && minor < MIN_NODE.minor)) {
  console.error('');
  console.error(`❌ Felta Inventory needs Node.js ${MIN_NODE.major}.${MIN_NODE.minor} or newer, but this computer has ${process.versions.node}.`);
  console.error('   Download the current "LTS" version from https://nodejs.org, install it, then start Felta again.');
  console.error('');
  process.exit(1);
}

// Optional settings file: a ".env" file in the Felta folder (see ".env.example"). Anything already set in the
// real environment wins over the file, so a one-off `set PORT=3002` still works.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
if (fs.existsSync(envFile)) {
  try {
    // Some Windows editors put an invisible marker (a "BOM") at the start of a text file, which would make the
    // first setting unreadable, so it is removed before parsing.
    const settings = parseEnv(fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, ''));
    for (const [name, value] of Object.entries(settings)) {
      if (process.env[name] === undefined) process.env[name] = value;
    }
    console.log(`⚙️  Settings read from ${envFile}`);
  } catch (err) {
    console.warn(`⚠️  Could not read the settings file (${envFile}): ${err.message}`);
    console.warn('   Felta will start with its standard settings instead.');
  }
}

try {
  await import('./main.js');
} catch (err) {
  console.error('');
  console.error('❌ Felta Inventory could not start:');
  console.error(err && err.stack ? err.stack : err);
  console.error('');
  process.exit(1);
}
