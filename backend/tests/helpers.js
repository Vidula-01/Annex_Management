const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'annexmanagement_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-123456';
process.env.BCRYPT_ROUNDS = '4';
if (!/_test$/.test(process.env.DB_NAME)) throw new Error('Refusing to run tests against a database not ending in _test');

const config = require('../config/env');
const { pool } = require('../config/db');

/** Drops and recreates the test database from database/schema.sql. */
async function resetDatabase() {
  const conn = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, multipleStatements: true });
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8').replace(/annexmanagement/g, config.db.database);
  await conn.query(`DROP DATABASE IF EXISTS \`${config.db.database}\``);
  await conn.query(sql);
  await conn.end();
}

async function startServer(createApp, opts) {
  const server = await new Promise((resolve) => { const s = createApp(opts).listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, token, cookie, redirect = 'manual' } = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch (_) { /* html */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  return { server, base, call, close: () => new Promise((r) => server.close(r)) };
}

module.exports = { resetDatabase, startServer, pool, config };
