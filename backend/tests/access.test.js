const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { resetDatabase, startServer, pool, config } = require('./helpers');
const createApp = require('../app');
const { createInitialAdmin } = require('../services/adminSetupService');
const { testOutbox } = require('../services/mailer');

const ADMIN_PW = 'Adm1n-Strong-Pass';
let api; let adminToken;
const logged = [];
const origLog = { log: console.log, warn: console.warn, error: console.error };

const login = (username, password) => api.call('POST', '/api/auth/login', { body: { username, password } });
const cookieOf = (r) => (r.headers.get('set-cookie') || '').split(';')[0];
const lastOtp = (email) => { const m = [...testOutbox].reverse().find((x) => x.to === email); return m && /\b(\d{6})\b/.exec(m.text)[1]; };

before(async () => {
  for (const k of ['log', 'warn', 'error']) console[k] = (...a) => { logged.push(a.join(' ')); };
  await resetDatabase();
  api = await startServer(createApp, { limits: { login: 1000, recovery: 1000 } });
  await createInitialAdmin({ username: 'owner', email: 'owner@annex.test', password: ADMIN_PW });
  adminToken = (await login('owner', ADMIN_PW)).json.data.token;
});
after(async () => { Object.assign(console, origLog); await api.close(); await pool.end(); });

describe('1-4 Public visitor', () => {
  test('1. can view the home page and login route (React shell); no Register anywhere', async () => {
    const r = await api.call('GET', '/');
    assert.equal(r.status, 200);
    assert.match(r.text, /id="root"/); // the React app renders the Login link; the shell is served for every public route
    assert.doesNotMatch(r.text, /register|sign\s?up/i);
    assert.equal((await api.call('GET', '/login')).status, 200);
  });
  test('2. cannot open admin dashboard (redirected to login)', async () => {
    const r = await api.call('GET', '/admin/dashboard');
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/login');
  });
  test('3. cannot open resident dashboard (redirected to login)', async () => {
    const r = await api.call('GET', '/resident/dashboard');
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/login');
  });
  test('4. cannot create any account (no register route; admin-only APIs return 401)', async () => {
    assert.equal((await api.call('POST', '/api/auth/register', { body: { username: 'x', password: 'y' } })).status, 404);
    assert.equal((await api.call('POST', '/api/residents', { body: {} })).status, 401);
    assert.equal((await api.call('POST', '/api/admins', { body: {} })).status, 401);
    assert.equal((await api.call('GET', '/api/residents')).status, 401);
  });
});

describe('Initial admin setup', () => {
  test('is refused once an admin exists', async () => {
    await assert.rejects(createInitialAdmin({ username: 'second', email: 's@annex.test', password: ADMIN_PW }), /Setup already completed/);
  });
  test('rejects weak passwords', async () => {
    await pool.query('DELETE FROM users'); // empty DB only for this check
    await assert.rejects(createInitialAdmin({ username: 'weak', email: 'w@annex.test', password: 'short' }));
    await createInitialAdmin({ username: 'owner', email: 'owner@annex.test', password: ADMIN_PW });
    adminToken = (await login('owner', ADMIN_PW)).json.data.token;
  });
  test('stores a bcrypt hash, not the password', async () => {
    const [[u]] = await pool.query("SELECT password_hash FROM users WHERE username = 'owner'");
    assert.match(u.password_hash, /^\$2[aby]\$/); assert.notEqual(u.password_hash, ADMIN_PW);
  });
});

describe('Admin login, JWT and roles', () => {
  test('valid admin login redirects to admin dashboard', async () => {
    const r = await login('owner', ADMIN_PW);
    assert.equal(r.status, 200); assert.equal(r.json.data.redirect, '/admin/dashboard'); assert.equal(r.json.data.user.role, 'admin');
    assert.equal(r.json.data.user.password_hash, undefined);
  });
  test('invalid password and invalid username give the same 401', async () => {
    const a = await login('owner', 'Wrong-Password-1'); const b = await login('nobody', 'Wrong-Password-1');
    assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.json.message, b.json.message);
  });
  test('expired and forged tokens are rejected', async () => {
    const [[u]] = await pool.query("SELECT id, token_version FROM users WHERE username='owner'");
    const expired = jwt.sign({ sub: u.id, tv: u.token_version }, config.jwt.secret, { expiresIn: -10 });
    const forged = jwt.sign({ sub: u.id, tv: u.token_version, role: 'admin' }, 'some-other-secret-some-other-secret-1');
    assert.equal((await api.call('GET', '/api/auth/me', { token: expired })).status, 401);
    assert.equal((await api.call('GET', '/api/auth/me', { token: forged })).status, 401);
  });
  test('login rate limiting returns 429', async () => {
    const limited = await startServer(createApp, { limits: { login: 3 } });
    let last;
    for (let i = 0; i < 4; i++) last = await limited.call('POST', '/api/auth/login', { body: { username: 'owner', password: 'Nope-Nope-123' } });
    await limited.close();
    assert.equal(last.status, 429);
  });
});

let roomId; let bedId; let resident; let tempPw; let residentToken;

describe('5-8 Admin creates resident; first login; role isolation', () => {
  test('admin creates room and bed', async () => {
    const room = await api.call('POST', '/api/rooms', { token: adminToken, body: { room_number: 'A1', monthly_rent: 15000, capacity: 1 } });
    assert.equal(room.status, 201); roomId = room.json.data.room.id;
    const bed = await api.call('POST', '/api/beds', { token: adminToken, body: { room_id: roomId, bed_number: 'B1' } });
    assert.equal(bed.status, 201); bedId = bed.json.data.bed.id;
    const extra = await api.call('POST', '/api/beds', { token: adminToken, body: { room_id: roomId, bed_number: 'B2' } });
    assert.equal(extra.status, 409); // beds cannot exceed capacity
  });
  test('5. admin creates a resident account with bed (transaction), temp password returned once', async () => {
    const r = await api.call('POST', '/api/residents', { token: adminToken, body: {
      full_name: 'Nimal Perera', email: 'nimal@example.com', phone: '0771234567', address: '12 Lake Rd',
      emergency_contact: 'Kamala', emergency_phone: '0711234567', username: 'nimal', bed_id: bedId } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    resident = r.json.data.resident; tempPw = r.json.data.temporaryPassword;
    assert.ok(tempPw.length >= 12); assert.equal(r.json.data.mustChangePassword, true);
    assert.equal(resident.room_number, 'A1'); assert.equal(JSON.stringify(r.json).includes('password_hash'), false);
    const [[u]] = await pool.query("SELECT password_hash, must_change_password, role FROM users WHERE username='nimal'");
    assert.match(u.password_hash, /^\$2[aby]\$/); assert.equal(u.must_change_password, 1); assert.equal(u.role, 'resident');
    const [[bed]] = await pool.query('SELECT status FROM beds WHERE id = ?', [bedId]); assert.equal(bed.status, 'occupied');
  });
  test('creation is atomic: failed bed allocation leaves no user behind', async () => {
    const r = await api.call('POST', '/api/residents', { token: adminToken, body: {
      full_name: 'Atomic Test', email: 'atomic@example.com', phone: '0771234560', username: 'atomic', bed_id: bedId } });
    assert.equal(r.status, 409);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE username = 'atomic'"); assert.equal(n, 0);
  });
  test('duplicate username/email rejected; invalid input rejected', async () => {
    const dup = await api.call('POST', '/api/residents', { token: adminToken, body: { full_name: 'Dup', email: 'nimal@example.com', phone: '0771234561', username: 'nimal' } });
    assert.equal(dup.status, 409);
    const bad = await api.call('POST', '/api/residents', { token: adminToken, body: { full_name: '', email: 'not-an-email', phone: 'abc', username: 'a b' } });
    assert.equal(bad.status, 400); assert.ok(bad.json.errors.length >= 3);
  });
  test('6. resident logs in with temporary credentials and is told to change password', async () => {
    const r = await login('nimal', tempPw);
    assert.equal(r.status, 200); assert.equal(r.json.data.user.mustChangePassword, true);
    assert.equal(r.json.data.redirect, '/change-password'); residentToken = r.json.data.token;
  });
  test('7. dashboard access is blocked until the password is changed', async () => {
    const api1 = await api.call('GET', '/api/resident/profile', { token: residentToken });
    assert.equal(api1.status, 403); assert.equal(api1.json.code, 'PASSWORD_CHANGE_REQUIRED');
    const l = await api.call('POST', '/api/auth/login', { body: { username: 'nimal', password: tempPw } });
    const page = await api.call('GET', '/resident/dashboard', { cookie: cookieOf(l) });
    assert.equal(page.status, 302); assert.equal(page.headers.get('location'), '/change-password');
    assert.equal((await api.call('GET', '/api/auth/me', { token: residentToken })).status, 200); // allowed
  });
  test('weak / wrong-current / same password rejected; valid change works and revokes old token', async () => {
    const t = residentToken;
    assert.equal((await api.call('POST', '/api/auth/change-password', { token: t, body: { currentPassword: tempPw, newPassword: 'weak' } })).status, 400);
    assert.equal((await api.call('POST', '/api/auth/change-password', { token: t, body: { currentPassword: 'Wrong-Wrong-1x', newPassword: 'Tenant-New-Pass-77' } })).status, 400);
    assert.equal((await api.call('POST', '/api/auth/change-password', { token: t, body: { currentPassword: tempPw, newPassword: tempPw } })).status, 400);
    const ok = await api.call('POST', '/api/auth/change-password', { token: t, body: { currentPassword: tempPw, newPassword: 'Tenant-New-Pass-77' } });
    assert.equal(ok.status, 200); assert.equal(ok.json.data.redirect, '/resident/dashboard');
    assert.equal((await api.call('GET', '/api/auth/me', { token: t })).status, 401);      // old token revoked
    assert.equal((await login('nimal', tempPw)).status, 401);                              // old password dead
    const l = await login('nimal', 'Tenant-New-Pass-77'); assert.equal(l.status, 200);
    assert.equal(l.json.data.user.mustChangePassword, false); residentToken = l.json.data.token;
  });
  test('8. resident can use resident features and sees own room', async () => {
    const r = await api.call('GET', '/api/resident/profile', { token: residentToken });
    assert.equal(r.status, 200); assert.equal(r.json.data.profile.room_number, 'A1'); assert.equal(r.json.data.profile.username, 'nimal');
    const l = await api.call('POST', '/api/auth/login', { body: { username: 'nimal', password: 'Tenant-New-Pass-77' } });
    assert.equal((await api.call('GET', '/resident/dashboard', { cookie: cookieOf(l) })).status, 200);
  });
  test('9. resident cannot reach admin APIs or admin pages', async () => {
    for (const [m, u, b] of [['GET', '/api/residents'], ['GET', `/api/residents/${resident.id}`], ['POST', '/api/residents', {}], ['PATCH', `/api/residents/${resident.id}/status`, { status: 'inactive' }],
      ['POST', `/api/residents/${resident.id}/reset-password`], ['POST', '/api/admins', {}], ['GET', '/api/rooms'], ['POST', '/api/allocations', {}]]) {
      assert.equal((await api.call(m, u, { token: residentToken, body: b })).status, 403, `${m} ${u}`);
    }
    const l = await api.call('POST', '/api/auth/login', { body: { username: 'nimal', password: 'Tenant-New-Pass-77' } });
    const page = await api.call('GET', '/admin/dashboard', { cookie: cookieOf(l) });
    assert.equal(page.status, 302); assert.equal(page.headers.get('location'), '/login');
  });
  test('role claim inside a token (even correctly signed) cannot elevate privileges', async () => {
    const [[u]] = await pool.query("SELECT id, token_version FROM users WHERE username='nimal'");
    const t = jwt.sign({ sub: u.id, tv: u.token_version, role: 'admin' }, config.jwt.secret);
    assert.equal((await api.call('GET', '/api/residents', { token: t })).status, 403);
  });
  test('login ignores a role supplied by the client', async () => {
    const r = await api.call('POST', '/api/auth/login', { body: { username: 'nimal', password: 'Tenant-New-Pass-77', role: 'admin' } });
    assert.equal(r.json.data.user.role, 'resident'); assert.equal(r.json.data.redirect, '/resident/dashboard');
  });
});

describe('Admin account management and allocations', () => {
  test('admin can list, search, view and edit residents', async () => {
    const l = await api.call('GET', '/api/residents?search=nimal', { token: adminToken });
    assert.equal(l.status, 200); assert.equal(l.json.data.residents.length, 1); assert.equal(l.json.data.pagination.total, 1);
    assert.equal((await api.call('GET', '/api/residents?search=zzzz', { token: adminToken })).json.data.residents.length, 0);
    const u = await api.call('PUT', `/api/residents/${resident.id}`, { token: adminToken, body: { full_name: 'Nimal P. Perera', phone: '0779999999', email: 'nimal.p@example.com' } });
    assert.equal(u.status, 200); assert.equal(u.json.data.resident.full_name, 'Nimal P. Perera'); assert.equal(u.json.data.resident.email, 'nimal.p@example.com');
  });
  test('SQL-injection style search string is handled safely', async () => {
    const r = await api.call('GET', `/api/residents?search=${encodeURIComponent("' OR 1=1 --")}`, { token: adminToken });
    assert.equal(r.status, 200); assert.equal(r.json.data.residents.length, 0);
  });
  test('duplicate allocation and over-capacity are prevented; ending frees the bed', async () => {
    const r2 = await api.call('POST', '/api/residents', { token: adminToken, body: { full_name: 'Second', email: 'second@example.com', phone: '0771234562', username: 'second' } });
    const r2id = r2.json.data.resident.id;
    const dupBed = await api.call('POST', '/api/allocations', { token: adminToken, body: { resident_id: r2id, bed_id: bedId } });
    assert.equal(dupBed.status, 409);
    await pool.query("INSERT INTO beds (room_id, bed_number) VALUES (?, 'ROGUE')", [roomId]); // bypass API to exceed capacity
    const [[rogue]] = await pool.query("SELECT id FROM beds WHERE bed_number='ROGUE'");
    const over = await api.call('POST', '/api/allocations', { token: adminToken, body: { resident_id: r2id, bed_id: rogue.id } });
    assert.equal(over.status, 409); assert.match(over.json.message, /capacity/i);
    const [[a]] = await pool.query("SELECT id FROM allocations WHERE resident_id = ? AND status='active'", [resident.id]);
    assert.equal((await api.call('PATCH', `/api/allocations/${a.id}/end`, { token: adminToken, body: {} })).status, 200);
    assert.equal((await api.call('PATCH', `/api/allocations/${a.id}/end`, { token: adminToken, body: {} })).status, 409);
    assert.equal((await api.call('POST', '/api/allocations', { token: adminToken, body: { resident_id: r2id, bed_id: bedId } })).status, 201);
  });
  test('concurrent allocations of one bed: exactly one wins', async () => {
    await pool.query("INSERT INTO rooms (room_number, monthly_rent, capacity) VALUES ('RACE', 1000, 5)");
    const [[rm]] = await pool.query("SELECT id FROM rooms WHERE room_number='RACE'");
    await pool.query('INSERT INTO beds (room_id, bed_number) VALUES (?, ?)', [rm.id, 'R1']);
    const [[bd]] = await pool.query("SELECT id FROM beds WHERE bed_number='R1'");
    const ids = [];
    for (const n of ['race1', 'race2', 'race3']) {
      ids.push((await api.call('POST', '/api/residents', { token: adminToken, body: { full_name: n, email: `${n}@example.com`, phone: '0771234563', username: n } })).json.data.resident.id);
    }
    const results = await Promise.all(ids.map((id) => api.call('POST', '/api/allocations', { token: adminToken, body: { resident_id: id, bed_id: bd.id } })));
    assert.equal(results.filter((x) => x.status === 201).length, 1);
    assert.equal(results.filter((x) => x.status === 409).length, 2);
  });
  test('admin can create an additional admin; new admin must change password', async () => {
    const r = await api.call('POST', '/api/admins', { token: adminToken, body: { username: 'manager', email: 'manager@annex.test' } });
    assert.equal(r.status, 201);
    const l = await login('manager', r.json.data.temporaryPassword);
    assert.equal(l.json.data.redirect, '/change-password');
    assert.equal((await api.call('GET', '/api/residents', { token: l.json.data.token })).status, 403);
  });
  test('admin cannot deactivate their own account', async () => {
    const [[me]] = await pool.query("SELECT id FROM users WHERE username='owner'");
    assert.equal((await api.call('PATCH', `/api/admins/${me.id}/status`, { token: adminToken, body: { status: 'inactive' } })).status, 400);
  });
});

describe('10-11 Deactivation; admin-assisted recovery', () => {
  test('10. admin deactivates resident; existing session dies immediately', async () => {
    const r = await api.call('PATCH', `/api/residents/${resident.id}/status`, { token: adminToken, body: { status: 'inactive' } });
    assert.equal(r.status, 200); assert.equal(r.json.data.resident.status, 'inactive');
    assert.equal((await api.call('GET', '/api/resident/profile', { token: residentToken })).status, 401);
  });
  test('11. deactivated resident cannot log in (correct password -> 403; wrong -> 401)', async () => {
    assert.equal((await login('nimal', 'Tenant-New-Pass-77')).status, 403);
    assert.equal((await login('nimal', 'Wrong-Password-12')).status, 401);
    const pageCheck = await api.call('POST', '/api/auth/forgot-password', { body: { identifier: 'nimal' } });
    assert.equal(pageCheck.status, 200);
    assert.equal(lastOtp('nimal.p@example.com'), undefined); // no OTP for inactive accounts
  });
  test('admin reactivates and generates a temporary password; resident must change it', async () => {
    await api.call('PATCH', `/api/residents/${resident.id}/status`, { token: adminToken, body: { status: 'active' } });
    const r = await api.call('POST', `/api/residents/${resident.id}/reset-password`, { token: adminToken });
    assert.equal(r.status, 200); const tmp = r.json.data.temporaryPassword;
    assert.equal((await login('nimal', 'Tenant-New-Pass-77')).status, 401);
    const l = await login('nimal', tmp);
    assert.equal(l.status, 200); assert.equal(l.json.data.redirect, '/change-password');
    const c = await api.call('POST', '/api/auth/change-password', { token: l.json.data.token, body: { currentPassword: tmp, newPassword: 'Tenant-Final-Pass-88' } });
    assert.equal(c.status, 200);
  });
});

describe('12 Forgot password via email OTP (both roles)', () => {
  const flow = (label, username, email, oldPw, newPw) => test(`${label}: full OTP recovery`, async () => {
    const before = testOutbox.length;
    const unknown = await api.call('POST', '/api/auth/forgot-password', { body: { identifier: 'ghost-user' } });
    const known = await api.call('POST', '/api/auth/forgot-password', { body: { identifier: username } });
    assert.equal(unknown.status, 200); assert.equal(known.status, 200);
    assert.equal(unknown.json.message, known.json.message);               // no account enumeration
    assert.equal(testOutbox.length, before + 1);
    const otp = lastOtp(email); assert.match(otp, /^\d{6}$/);
    const [[row]] = await pool.query('SELECT otp_hash FROM password_resets ORDER BY id DESC LIMIT 1');
    assert.notEqual(row.otp_hash, otp); assert.equal(row.otp_hash.length, 64);

    const wrong = await api.call('POST', '/api/auth/verify-otp', { body: { identifier: username, otp: otp === '000000' ? '111111' : '000000' } });
    assert.equal(wrong.status, 400);
    const good = await api.call('POST', '/api/auth/verify-otp', { body: { identifier: username, otp } });
    assert.equal(good.status, 200); const token = good.json.data.resetToken;
    assert.equal((await api.call('POST', '/api/auth/verify-otp', { body: { identifier: username, otp } })).status, 400); // OTP reuse
    assert.equal((await api.call('POST', '/api/auth/reset-password', { body: { resetToken: token, newPassword: 'weak' } })).status, 400);
    assert.equal((await api.call('POST', '/api/auth/reset-password', { body: { resetToken: 'f'.repeat(64), newPassword: newPw } })).status, 400);
    assert.equal((await api.call('POST', '/api/auth/reset-password', { body: { resetToken: token, newPassword: newPw } })).status, 200);
    assert.equal((await api.call('POST', '/api/auth/reset-password', { body: { resetToken: token, newPassword: newPw + 'x' } })).status, 400); // token reuse
    assert.equal((await login(username, oldPw)).status, 401);
    const l = await login(username, newPw); assert.equal(l.status, 200); assert.equal(l.json.data.user.mustChangePassword, false);
  });
  flow('admin', 'owner', 'owner@annex.test', ADMIN_PW, 'Adm1n-Recovered-Pass');
  flow('resident', 'nimal', 'nimal.p@example.com', 'Tenant-Final-Pass-88', 'Tenant-Recovered-99');

  test('expired OTP is rejected', async () => {
    await api.call('POST', '/api/auth/forgot-password', { body: { identifier: 'nimal' } });
    const otp = lastOtp('nimal.p@example.com');
    await pool.query('UPDATE password_resets SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE used_at IS NULL');
    assert.equal((await api.call('POST', '/api/auth/verify-otp', { body: { identifier: 'nimal', otp } })).status, 400);
  });
  test('OTP is locked after 5 wrong attempts even if the right code is then supplied', async () => {
    await api.call('POST', '/api/auth/forgot-password', { body: { identifier: 'nimal' } });
    const otp = lastOtp('nimal.p@example.com'); const wrong = otp === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) await api.call('POST', '/api/auth/verify-otp', { body: { identifier: 'nimal', otp: wrong } });
    assert.equal((await api.call('POST', '/api/auth/verify-otp', { body: { identifier: 'nimal', otp } })).status, 400);
  });
  test('logout revokes the session', async () => {
    const l = await login('owner', 'Adm1n-Recovered-Pass');
    assert.equal((await api.call('POST', '/api/auth/logout', { token: l.json.data.token })).status, 200);
    assert.equal((await api.call('GET', '/api/auth/me', { token: l.json.data.token })).status, 401);
  });
});

describe('Hygiene', () => {
  test('no password, temporary password or OTP ever appeared in logs', () => {
    const blob = logged.join('\n');
    for (const secret of [ADMIN_PW, tempPw, 'Tenant-New-Pass-77', 'Tenant-Final-Pass-88', 'Tenant-Recovered-99', 'Adm1n-Recovered-Pass']) assert.equal(blob.includes(secret), false);
    for (const m of testOutbox) assert.equal(blob.includes(/\d{6}/.exec(m.text)[0] + '"'), false);
  });
  test('malformed JSON and unknown API routes give clean JSON errors', async () => {
    const r = await fetch(api.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.equal(r.status, 400); assert.equal((await r.json()).success, false);
    assert.equal((await api.call('GET', '/api/nope')).status, 404);
  });
});
