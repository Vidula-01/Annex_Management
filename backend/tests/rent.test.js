const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, startServer, pool } = require('./helpers');
const createApp = require('../app');
const { createInitialAdmin } = require('../services/adminSetupService');
const { testOutbox } = require('../services/mailer');
const rent = require('../services/rentService');

const ADMIN_PW = 'Adm1n-Strong-Pass';
const RESIDENT_PW = 'Tenant-New-Pass-77';
let api; let adminToken;
const people = {};
const logged = [];
const origLog = { log: console.log, warn: console.warn, error: console.error };
const shift = (days) => { const d = new Date(); return rent.localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)); };
const month = rent.currentMonth();
const label = `Rent ${month}`;
const invoiceOf = async (key) => (await pool.query('SELECT * FROM payments WHERE resident_id = ? AND description = ?', [people[key].id, label]))[0][0];
const generate = (body = {}, token = adminToken) => api.call('POST', '/api/payments/generate-rent', { token, body });

async function addResident(key, roomNumber, monthlyRent) {
  const room = await api.call('POST', '/api/rooms', { token: adminToken, body: { room_number: roomNumber, monthly_rent: monthlyRent, capacity: 1 } });
  const bed = await api.call('POST', '/api/beds', { token: adminToken, body: { room_id: room.json.data.room.id, bed_number: 'B1' } });
  const r = await api.call('POST', '/api/residents', { token: adminToken, body: {
    full_name: `Resident ${key}`, email: `${key}@example.com`, phone: '0771234567', username: `res_${key}`, bed_id: bed.json.data.bed.id } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  people[key] = { id: r.json.data.resident.id, email: `${key}@example.com`, tempPw: r.json.data.temporaryPassword };
}

before(async () => {
  for (const k of ['log', 'warn', 'error']) console[k] = (...a) => { logged.push(a.join(' ')); };
  await resetDatabase();
  api = await startServer(createApp, { limits: { login: 1000, recovery: 1000 } });
  await createInitialAdmin({ username: 'owner', email: 'owner@annex.test', password: ADMIN_PW });
  adminToken = (await api.call('POST', '/api/auth/login', { body: { username: 'owner', password: ADMIN_PW } })).json.data.token;
  await addResident('a', 'A1', 15000);
  await addResident('b', 'A2', 15000);
  await addResident('c', 'A3', 20000);
  // Resident B already paid this month's rent by hand before the feature existed.
  const manual = await api.call('POST', '/api/payments', { token: adminToken, body: { resident_id: people.b.id, amount: 15000, payment_date: shift(0), status: 'paid' } });
  assert.equal(manual.status, 201);
});
after(async () => { Object.assign(console, origLog); await api.close(); await pool.end(); });

describe('Monthly rent invoices', () => {
  test('generates one pending invoice per active resident and skips residents already paid this month', async () => {
    const r = await generate();
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.data.month, month);
    assert.equal(r.json.data.created, 2); // A and C; B has a manual paid record
    const a = await invoiceOf('a');
    assert.equal(a.status, 'pending'); assert.equal(Number(a.amount), 15000);
    assert.equal(Number((await invoiceOf('c')).amount), 20000);
    assert.equal(await invoiceOf('b'), undefined);
  });

  test('running it again creates nothing (idempotent)', async () => {
    assert.equal((await generate()).json.data.created, 0);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM payments WHERE description = ?', [label]);
    assert.equal(n, 2);
  });

  test('only admins can generate; month is validated', async () => {
    assert.equal((await generate({}, null)).status, 401);
    const login = await api.call('POST', '/api/auth/login', { body: { username: 'res_a', password: people.a.tempPw } });
    const cp = await api.call('POST', '/api/auth/change-password', { token: login.json.data.token, body: { currentPassword: people.a.tempPw, newPassword: RESIDENT_PW } });
    people.a.token = cp.json.data.token;
    assert.equal((await generate({}, people.a.token)).status, 403);
    assert.equal((await generate({ month: 'nope' })).status, 400);
    assert.equal((await generate({ month: '2099-01' })).status, 400);
  });

  test('a resident sees their own invoice, and only theirs', async () => {
    const r = await api.call('GET', '/api/payments', { token: people.a.token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.payments.map((p) => p.description), [label]);
  });

  test('pending invoices past the grace period become overdue', async () => {
    await pool.query('UPDATE payments SET payment_date = ? WHERE resident_id = ? AND description = ?', [shift(-20), people.a.id, label]);
    const r = await generate();
    assert.ok(r.json.data.overdue >= 1);
    assert.equal((await invoiceOf('a')).status, 'overdue');
    assert.equal((await invoiceOf('c')).status, 'pending'); // due recently, still within grace
  });

  test('reminder email goes out once, on the right day, to the right resident', async () => {
    await pool.query('UPDATE payments SET payment_date = ? WHERE resident_id = ? AND description = ?', [shift(3), people.c.id, label]);
    const before = testOutbox.length;
    assert.equal(await rent.sendReminders(), 1);
    const mail = testOutbox[before];
    assert.equal(mail.to, people.c.email); assert.match(mail.subject, /due on/); assert.match(mail.text, /Rs\. 20,000/);
    assert.equal(await rent.sendReminders(), 0); // not repeated
  });

  test('admin marks an invoice paid with method and date', async () => {
    const a = await invoiceOf('a');
    const r = await api.call('PATCH', `/api/payments/${a.id}`, { token: adminToken, body: { status: 'paid', payment_method: 'bank_transfer', payment_date: shift(0) } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const paid = await invoiceOf('a');
    assert.equal(paid.status, 'paid'); assert.equal(paid.payment_method, 'bank_transfer'); assert.equal(paid.payment_date, shift(0));
    assert.equal((await api.call('PATCH', `/api/payments/${a.id}`, { token: adminToken, body: { status: 'paid', payment_method: 'bitcoin' } })).status, 400);
  });

  test('a cancelled invoice is not regenerated', async () => {
    const c = await invoiceOf('c');
    await api.call('PATCH', `/api/payments/${c.id}`, { token: adminToken, body: { status: 'cancelled' } });
    assert.equal((await generate()).json.data.created, 0);
    assert.equal((await invoiceOf('c')).status, 'cancelled');
  });
});

describe('Public contact form protection', () => {
  const msg = { name: 'Visitor', email: 'visitor@example.com', message: 'Is a room free next month?' };
  const stored = async () => (await pool.query('SELECT COUNT(*) AS n FROM contact_messages'))[0][0].n;

  test('honeypot field: bots get a normal-looking reply but nothing is stored', async () => {
    const before = await stored();
    const bot = await api.call('POST', '/api/contact', { body: { ...msg, website: 'http://spam.example' } });
    assert.equal(bot.status, 201); assert.equal(await stored(), before);
    assert.equal((await api.call('POST', '/api/contact', { body: msg })).status, 201);
    assert.equal(await stored(), before + 1);
  });

  test('rate limit returns 429 after too many messages from one address', async () => {
    const limited = await startServer(createApp, { limits: { contact: 2 } });
    try {
      assert.equal((await limited.call('POST', '/api/contact', { body: msg })).status, 201);
      assert.equal((await limited.call('POST', '/api/contact', { body: msg })).status, 201);
      assert.equal((await limited.call('POST', '/api/contact', { body: msg })).status, 429);
    } finally { await limited.close(); }
  });
});
