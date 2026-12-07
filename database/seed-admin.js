#!/usr/bin/env node
/**
 * One-time initial admin creation.
 *   node database/seed-admin.js --username owner --email owner@example.com
 * The password is typed at a hidden prompt (or generated with --generate and shown once).
 * The script refuses to run if any admin already exists.
 */
const path = require('path');
const readline = require('readline');
require(path.join(__dirname, '..', 'backend', 'config', 'env')).assertValid();
const { createInitialAdmin } = require('../backend/services/adminSetupService');
const { pool } = require('../backend/config/db');
const { generateTempPassword } = require('../backend/utils/password');

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined; };

function ask(q, hidden) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); };
  return new Promise((r) => rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); r(a); }));
}

(async () => {
  try {
    const username = arg('username') || (await ask('Admin username: '));
    const email = arg('email') || (await ask('Admin email: '));
    let password;
    if (process.argv.includes('--generate')) password = generateTempPassword(16);
    else {
      password = await ask('Admin password (min 10 chars, upper+lower+digit): ', true);
      if (password !== (await ask('Repeat password: ', true))) throw new Error('Passwords do not match');
    }
    await createInitialAdmin({ username, email, password });
    console.log(`Admin "${username}" created.`);
    if (process.argv.includes('--generate')) console.log(`Generated password (shown once, store it safely): ${password}`);
  } catch (err) {
    console.error('Setup failed:', err.message, err.errors ? err.errors.join('; ') : '');
    process.exitCode = 1;
  } finally { await pool.end(); }
})();
