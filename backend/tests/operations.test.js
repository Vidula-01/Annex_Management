const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, startServer, pool } = require('./helpers');
const createApp = require('../app');
const { createInitialAdmin } = require('../services/adminSetupService');
const { testOutbox } = require('../services/mailer');
const notify = require('../services/notificationService');
const rent = require('../services/rentService');
const { migrate } = require('../services/migrate');

const ADMIN_PW = 'Adm1n-Strong-Pass';
const RESIDENT_PW = 'Tenant-New-Pass-77';
let api; let adminToken;
const people = {}; const rooms = {};
const origLog = { log: console.log, warn: console.warn, error: console.error };
const A = (method, url, body) => api.call(method, url, { token: adminToken, body });
const R = (key, method, url, body) => api.call(method, url, { token: people[key].token, body });
const mailsTo = (email, re) => testOutbox.filter((m) => m.to === email && re.test(m.subject));

async function makeRoom(number, capacity, monthlyRent = 15000, beds = capacity) {
  const room = (await A('POST', '/api/rooms', { room_number: number, monthly_rent: monthlyRent, capacity })).json.data.room;
  const bedIds = [];
  for (let i = 1; i <= beds; i++) bedIds.push((await A('POST', '/api/beds', { room_id: room.id, bed_number: `B${i}` })).json.data.bed.id);
  rooms[number] = { id: room.id, beds: bedIds };
}
async function makeResident(key, bedId) {
  const r = await A('POST', '/api/residents', { full_name: `Resident ${key}`, email: `${key}@example.com`, phone: '0771234567', username: `ops_${key}`, ...(bedId ? { bed_id: bedId } : {}) });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const login = await api.call('POST', '/api/auth/login', { body: { username: `ops_${key}`, password: r.json.data.temporaryPassword } });
  const cp = await api.call('POST', '/api/auth/change-password', { token: login.json.data.token, body: { currentPassword: r.json.data.temporaryPassword, newPassword: RESIDENT_PW } });
  assert.equal(cp.status, 200, JSON.stringify(cp.json));
  people[key] = { id: r.json.data.resident.id, email: `${key}@example.com`, token: cp.json.data.token };
}
const activeAlloc = async (key) => (await pool.query("SELECT a.*, b.room_id FROM allocations a JOIN beds b ON b.id = a.bed_id WHERE a.resident_id = ? AND a.status = 'active'", [people[key].id]))[0][0];

before(async () => {
  for (const k of ['log', 'warn', 'error']) console[k] = () => {};
  await resetDatabase();
  api = await startServer(createApp, { limits: { login: 1000, recovery: 1000 } });
  await createInitialAdmin({ username: 'owner', email: 'owner@annex.test', password: ADMIN_PW });
  adminToken = (await api.call('POST', '/api/auth/login', { body: { username: 'owner', password: ADMIN_PW } })).json.data.token;
  await makeRoom('R1', 1); await makeRoom('R2', 1); await makeRoom('R3', 2); await makeRoom('R4', 1, 9000, 1);
  await makeResident('ann', rooms.R1.beds[0]); // lives in R1
  await makeResident('bob', rooms.R3.beds[0]); // lives in R3
  await makeResident('cat'); // no room
});
after(async () => { Object.assign(console, origLog); await notify.flush(); await api.close(); await pool.end(); });

describe('Payments', () => {
  test('admin records a payment against the resident\'s own allocation', async () => {
    const alloc = await activeAlloc('ann');
    const r = await A('POST', '/api/payments', { resident_id: people.ann.id, allocation_id: alloc.id, amount: 15000, payment_date: '2026-01-05', description: 'Deposit' });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.data.payment.allocation_id, alloc.id); assert.equal(r.json.data.payment.status, 'paid');
  });

  test('an allocation that belongs to someone else (or does not exist) is refused', async () => {
    const bobs = await activeAlloc('bob');
    const wrong = await A('POST', '/api/payments', { resident_id: people.ann.id, allocation_id: bobs.id, amount: 100, payment_date: '2026-01-05' });
    assert.equal(wrong.status, 400); assert.match(wrong.json.message, /does not belong/);
    assert.equal((await A('POST', '/api/payments', { resident_id: people.ann.id, allocation_id: 999999, amount: 100, payment_date: '2026-01-05' })).status, 404);
    assert.equal((await A('POST', '/api/payments', { resident_id: 999999, amount: 100, payment_date: '2026-01-05' })).status, 404);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM payments WHERE resident_id = ? AND amount = 100', [people.ann.id]);
    assert.equal(n, 0); // nothing was stored
  });

  test('input is validated', async () => {
    for (const body of [{ amount: 0 }, { amount: 'abc' }, { payment_date: '05/01/2026' }, { payment_method: 'bitcoin' }, { status: 'maybe' }]) {
      const r = await A('POST', '/api/payments', { resident_id: people.ann.id, amount: 50, payment_date: '2026-01-06', ...body });
      assert.equal(r.status, 400, JSON.stringify(body));
    }
  });

  test('residents cannot create or change payments, and only list their own', async () => {
    assert.equal((await R('ann', 'POST', '/api/payments', { resident_id: people.ann.id, amount: 1, payment_date: '2026-01-05' })).status, 403);
    assert.equal((await R('ann', 'PATCH', '/api/payments/1', { status: 'paid' })).status, 403);
    await A('POST', '/api/payments', { resident_id: people.bob.id, amount: 7000, payment_date: '2026-02-05', status: 'pending', description: 'Bob only' });
    const mine = await R('ann', 'GET', '/api/payments');
    assert.equal(mine.status, 200);
    assert.ok(mine.json.data.payments.length >= 1 && mine.json.data.payments.every((p) => p.resident_id === people.ann.id));
    // a resident cannot widen the query to someone else
    const sneaky = await R('ann', 'GET', `/api/payments?resident_id=${people.bob.id}`);
    assert.ok(sneaky.json.data.payments.every((p) => p.resident_id === people.ann.id));
  });

  test('lists are paginated and filterable', async () => {
    for (let i = 1; i <= 4; i++) await A('POST', '/api/payments', { resident_id: people.cat.id, amount: 100 + i, payment_date: `2026-03-0${i}`, status: i % 2 ? 'pending' : 'paid' });
    const page1 = (await A('GET', `/api/payments?resident_id=${people.cat.id}&limit=3&page=1`)).json.data;
    assert.equal(page1.payments.length, 3); assert.equal(page1.pagination.total, 4); assert.equal(page1.pagination.pages, 2);
    const page2 = (await A('GET', `/api/payments?resident_id=${people.cat.id}&limit=3&page=2`)).json.data;
    assert.equal(page2.payments.length, 1);
    assert.deepEqual(page1.payments.map((p) => p.payment_date), ['2026-03-04', '2026-03-03', '2026-03-02']); // newest first
    const pending = (await A('GET', `/api/payments?resident_id=${people.cat.id}&status=pending`)).json.data;
    assert.equal(pending.pagination.total, 2); assert.ok(pending.payments.every((p) => p.status === 'pending'));
    const range = (await A('GET', `/api/payments?resident_id=${people.cat.id}&from=2026-03-02&to=2026-03-03`)).json.data;
    assert.equal(range.pagination.total, 2);
  });

  test('admin can mark paid; unknown payment and bad status are rejected', async () => {
    const [[p]] = await pool.query("SELECT id FROM payments WHERE description = 'Bob only'");
    assert.equal((await A('PATCH', `/api/payments/${p.id}`, { status: 'paid', payment_method: 'cash' })).status, 200);
    assert.equal((await pool.query('SELECT status FROM payments WHERE id = ?', [p.id]))[0][0].status, 'paid');
    assert.equal((await A('PATCH', '/api/payments/999999', { status: 'paid' })).status, 404);
    assert.equal((await A('PATCH', `/api/payments/${p.id}`, { status: 'whatever' })).status, 400);
  });

  test('CSV export is admin-only, escapes values and neutralises spreadsheet formulas', async () => {
    await A('POST', '/api/payments', { resident_id: people.cat.id, amount: 55, payment_date: '2026-04-01', description: '=HYPERLINK("http://evil")' });
    await A('POST', '/api/payments', { resident_id: people.cat.id, amount: 56, payment_date: '2026-04-02', description: 'comma, "quoted"' });
    assert.equal((await api.call('GET', '/api/payments/export')).status, 401);
    assert.equal((await R('ann', 'GET', '/api/payments/export')).status, 403);
    const r = await A('GET', `/api/payments/export?resident_id=${people.cat.id}`);
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/csv/); assert.match(r.headers.get('content-disposition'), /attachment/);
    assert.match(r.text, /^\ufeff?ID,Date,Resident,Amount,Status/);
    assert.ok(r.text.includes("'=HYPERLINK"), 'formula must be prefixed so Excel shows it as text');
    assert.ok(r.text.includes('"comma, ""quoted"""'));
    assert.ok(!r.text.includes('Resident ann'), 'filter applies to the export');
  });

  test('outstanding dues report groups unpaid amounts per resident', async () => {
    const r = await A('GET', '/api/reports/dues');
    assert.equal(r.status, 200);
    const cat = r.json.data.rows.find((x) => x.resident_id === people.cat.id);
    assert.equal(cat.invoices, 2); assert.equal(Number(cat.outstanding), 101 + 103);
    assert.equal((await R('ann', 'GET', '/api/reports/dues')).status, 403);
  });
});

describe('Complaints', () => {
  let complaintId;
  test('only residents submit complaints, with validation', async () => {
    assert.equal((await A('POST', '/api/complaints', { subject: 'x', description: 'admins cannot file' })).status, 403);
    assert.equal((await R('ann', 'POST', '/api/complaints', { subject: '', description: 'no subject' })).status, 400);
    assert.equal((await R('ann', 'POST', '/api/complaints', { subject: 'Leak', description: 'ab' })).status, 400);
    const r = await R('ann', 'POST', '/api/complaints', { subject: 'Leaking tap', description: 'The bathroom tap leaks all night' });
    assert.equal(r.status, 201); complaintId = r.json.data.complaint_id;
  });

  test('residents see only their own; admin sees all and can filter by status', async () => {
    await R('bob', 'POST', '/api/complaints', { subject: 'Noise', description: 'Loud music after midnight' });
    const ann = (await R('ann', 'GET', '/api/complaints')).json.data;
    assert.deepEqual(ann.complaints.map((c) => c.subject), ['Leaking tap']);
    assert.equal((await R('cat', 'GET', '/api/complaints')).json.data.complaints.length, 0);
    const all = (await A('GET', '/api/complaints')).json.data;
    assert.equal(all.pagination.total, 2);
    assert.equal((await A('GET', '/api/complaints?status=resolved')).json.data.complaints.length, 0);
    assert.equal((await api.call('GET', '/api/complaints')).status, 401);
  });

  test('admin reply emails the resident; residents cannot update; unknown ids 404', async () => {
    assert.equal((await R('ann', 'PATCH', `/api/complaints/${complaintId}`, { status: 'resolved' })).status, 403);
    assert.equal((await A('PATCH', '/api/complaints/999999', { status: 'resolved' })).status, 404);
    assert.equal((await A('PATCH', `/api/complaints/${complaintId}`, { status: 'sleeping' })).status, 400);
    assert.equal((await A('PATCH', `/api/complaints/${complaintId}`, {})).status, 400);
    const r = await A('PATCH', `/api/complaints/${complaintId}`, { status: 'in_progress', admin_response: 'Plumber visits tomorrow.' });
    assert.equal(r.status, 200);
    await notify.flush();
    const mails = mailsTo('ann@example.com', /complaint/i);
    assert.equal(mails.length, 1);
    assert.match(mails[0].text, /Plumber visits tomorrow/); assert.match(mails[0].text, /in progress/);
    const mine = (await R('ann', 'GET', '/api/complaints')).json.data.complaints[0];
    assert.equal(mine.status, 'in_progress'); assert.equal(mine.admin_response, 'Plumber visits tomorrow.');
  });

  test('no email when nothing the resident can see has changed', async () => {
    const before = mailsTo('ann@example.com', /complaint/i).length;
    await A('PATCH', `/api/complaints/${complaintId}`, { status: 'in_progress', admin_response: 'Plumber visits tomorrow.' });
    await notify.flush();
    assert.equal(mailsTo('ann@example.com', /complaint/i).length, before);
  });
});

describe('Notices', () => {
  let draftId;
  test('only admins manage notices; validation applies', async () => {
    assert.equal((await R('ann', 'POST', '/api/notices', { title: 'Hi', content: 'Hello residents' })).status, 403);
    assert.equal((await api.call('POST', '/api/notices', { body: { title: 'Hi', content: 'Hello' } })).status, 401);
    assert.equal((await A('POST', '/api/notices', { title: '', content: 'x' })).status, 400);
    assert.equal((await A('POST', '/api/notices', { title: 'x', content: 'y', status: 'secret' })).status, 400);
  });

  test('drafts stay hidden from the public and residents; admins see them', async () => {
    const r = await A('POST', '/api/notices', { title: 'Water shut-off', content: 'No water on Sunday 9am-1pm.' });
    assert.equal(r.status, 201); draftId = r.json.data.notice_id;
    const pub = (await api.call('GET', '/api/notices')).json.data.notices;
    assert.ok(!pub.some((n) => n.id === draftId));
    assert.ok(!(await R('ann', 'GET', '/api/notices')).json.data.notices.some((n) => n.id === draftId));
    assert.ok((await A('GET', '/api/admin/notices')).json.data.notices.some((n) => n.id === draftId));
    assert.equal((await api.call('GET', '/api/admin/notices')).status, 401);
    await notify.flush();
    assert.equal(mailsTo('ann@example.com', /Water shut-off/).length, 0); // drafts are never emailed
  });

  test('publishing makes it public and emails every active resident exactly once', async () => {
    const r = await A('PUT', `/api/notices/${draftId}`, { status: 'published' });
    assert.equal(r.status, 200);
    assert.ok((await api.call('GET', '/api/notices')).json.data.notices.some((n) => n.id === draftId));
    await notify.flush();
    for (const key of ['ann', 'bob', 'cat']) assert.equal(mailsTo(`${key}@example.com`, /Notice: Water shut-off/).length, 1, key);
    assert.equal(testOutbox.filter((m) => /Water shut-off/.test(m.subject) && m.to.includes(',')).length, 0); // never one mail with many addressees
    await A('PUT', `/api/notices/${draftId}`, { content: 'Moved to Monday.' });
    await A('PUT', `/api/notices/${draftId}`, { status: 'published' });
    await notify.flush();
    assert.equal(mailsTo('ann@example.com', /Notice: Water shut-off/).length, 1); // edits / re-publishing do not re-send
  });

  test('a notice created as published is emailed on creation; deleted notices disappear', async () => {
    const r = await A('POST', '/api/notices', { title: 'Fire drill', content: 'Friday 5pm.', status: 'published' });
    await notify.flush();
    assert.equal(mailsTo('bob@example.com', /Fire drill/).length, 1);
    assert.equal((await A('DELETE', `/api/notices/${r.json.data.notice_id}`)).status, 200);
    assert.equal((await A('DELETE', `/api/notices/${r.json.data.notice_id}`)).status, 404);
    assert.ok(!(await api.call('GET', '/api/notices')).json.data.notices.some((n) => n.title === 'Fire drill'));
  });

  test('a deactivated resident is not emailed', async () => {
    await makeResident('eve');
    assert.equal((await A('PATCH', `/api/residents/${people.eve.id}/status`, { status: 'inactive' })).status, 200);
    await A('POST', '/api/notices', { title: 'Garden party', content: 'Saturday.', status: 'published' });
    await notify.flush();
    assert.equal(mailsTo('eve@example.com', /Garden party/).length, 0);
    assert.equal(mailsTo('ann@example.com', /Garden party/).length, 1);
  });
});

describe('Room change requests', () => {
  const create = (key, room, reason = 'Closer to my workplace') => R(key, 'POST', '/api/room-change-requests', { requested_room_id: rooms[room].id, reason });
  let reqId;

  test('requires an active allocation, a different usable room and no other pending request', async () => {
    assert.equal((await create('cat', 'R2')).status, 409); // no room yet
    assert.equal((await create('ann', 'R1')).status, 409); // already lives there
    assert.equal((await R('ann', 'POST', '/api/room-change-requests', { requested_room_id: 999999, reason: 'Anything at all' })).status, 404);
    assert.equal((await R('ann', 'POST', '/api/room-change-requests', { requested_room_id: rooms.R2.id, reason: 'no' })).status, 400);
    assert.equal((await A('POST', '/api/room-change-requests', { requested_room_id: rooms.R2.id, reason: 'Admins cannot ask' })).status, 403);
    const ok = await create('ann', 'R2'); assert.equal(ok.status, 201, JSON.stringify(ok.json)); reqId = ok.json.data.request_id;
    assert.equal((await create('ann', 'R4')).status, 409); // one pending request at a time
  });

  test('visibility: residents see only their own requests, admin sees all', async () => {
    assert.equal((await R('bob', 'GET', '/api/room-change-requests')).json.data.requests.length, 0);
    const mine = (await R('ann', 'GET', '/api/room-change-requests')).json.data.requests;
    assert.equal(mine.length, 1); assert.equal(mine[0].requested_room, 'R2');
    assert.equal((await A('GET', '/api/room-change-requests?status=pending')).json.data.pagination.total, 1);
  });

  test('only admins decide; a bad bed or status is rejected and nothing moves', async () => {
    assert.equal((await R('ann', 'PATCH', `/api/room-change-requests/${reqId}`, { status: 'approved' })).status, 403);
    assert.equal((await A('PATCH', `/api/room-change-requests/${reqId}`, { status: 'maybe' })).status, 400);
    assert.equal((await A('PATCH', `/api/room-change-requests/${reqId}`, { status: 'approved', bed_id: rooms.R3.beds[1] })).status, 400); // bed in another room
    assert.equal((await A('PATCH', '/api/room-change-requests/999999', { status: 'approved' })).status, 404);
    assert.equal((await activeAlloc('ann')).room_id, rooms.R1.id);
  });

  test('approval moves the resident: old bed freed, new bed taken, ended with today\'s local date, email sent', async () => {
    const oldAlloc = await activeAlloc('ann');
    const r = await A('PATCH', `/api/room-change-requests/${reqId}`, { status: 'approved', admin_response: 'Enjoy the new room.' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const now = await activeAlloc('ann');
    assert.equal(now.room_id, rooms.R2.id); assert.equal(now.start_date, rent.localDate());
    const [[ended]] = await pool.query('SELECT status, end_date FROM allocations WHERE id = ?', [oldAlloc.id]);
    assert.equal(ended.status, 'ended'); assert.equal(ended.end_date, rent.localDate());
    assert.equal((await pool.query('SELECT status FROM beds WHERE id = ?', [oldAlloc.bed_id]))[0][0].status, 'available');
    assert.equal((await pool.query('SELECT status FROM beds WHERE id = ?', [now.bed_id]))[0][0].status, 'occupied');
    await notify.flush();
    const mail = mailsTo('ann@example.com', /Room change request approved/)[0];
    assert.ok(mail); assert.match(mail.text, /Room R2/); assert.match(mail.text, /Enjoy the new room/);
    assert.equal((await A('PATCH', `/api/room-change-requests/${reqId}`, { status: 'rejected' })).status, 409); // already processed
  });

  test('approval still works when current_allocation_id is NULL (allocation row link was lost)', async () => {
    const q = await create('ann', 'R1'); assert.equal(q.status, 201);
    await pool.query('UPDATE room_change_requests SET current_allocation_id = NULL WHERE id = ?', [q.json.data.request_id]);
    const r = await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'approved' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal((await activeAlloc('ann')).room_id, rooms.R1.id);
  });

  test('a request with a stale allocation id follows the resident\'s real current allocation', async () => {
    const q = await create('ann', 'R2');
    const other = (await activeAlloc('bob')).id;
    await pool.query('UPDATE room_change_requests SET current_allocation_id = ? WHERE id = ?', [other, q.json.data.request_id]); // points at Bob's allocation
    assert.equal((await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'approved' })).status, 200);
    assert.equal((await activeAlloc('ann')).room_id, rooms.R2.id);
    assert.equal((await activeAlloc('bob')).room_id, rooms.R3.id); // Bob is untouched
  });

  test('no free bed: refused, and the resident keeps the current bed (rolled back)', async () => {
    const q = await create('ann', 'R1'); // R1 is empty now, so fill it first
    await makeResident('dan', rooms.R1.beds[0]);
    const before = await activeAlloc('ann');
    const r = await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'approved' });
    assert.equal(r.status, 409); assert.match(r.json.message, /No available bed/);
    const after = await activeAlloc('ann');
    assert.equal(after.id, before.id); assert.equal(after.room_id, rooms.R2.id);
    assert.equal((await pool.query('SELECT status FROM room_change_requests WHERE id = ?', [q.json.data.request_id]))[0][0].status, 'pending');
    // a request to a room that is simply gone from the resident's active allocation cannot be approved either
    await A('PATCH', `/api/allocations/${after.id}/end`, {});
    const r2 = await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'approved' });
    assert.equal(r2.status, 409); assert.match(r2.json.message, /no longer has an active allocation/);
    const rej = await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'rejected', admin_response: 'Room is full.' });
    assert.equal(rej.status, 200);
    await notify.flush();
    assert.match(mailsTo('ann@example.com', /Room change request rejected/)[0].text, /Room is full/);
  });

  test('a resident can cancel only their own pending request', async () => {
    const q = await create('bob', 'R4'); assert.equal(q.status, 201);
    assert.equal((await R('dan', 'PATCH', `/api/room-change-requests/${q.json.data.request_id}/cancel`)).status, 404);
    assert.equal((await R('bob', 'PATCH', `/api/room-change-requests/${q.json.data.request_id}/cancel`)).status, 200);
    assert.equal((await R('bob', 'PATCH', `/api/room-change-requests/${q.json.data.request_id}/cancel`)).status, 404);
    assert.equal((await A('PATCH', `/api/room-change-requests/${q.json.data.request_id}`, { status: 'approved' })).status, 409); // cancelled is final
  });
});

describe('Website settings', () => {
  test('anyone can read them; only admins can change them', async () => {
    const pub = await api.call('GET', '/api/website-settings');
    assert.equal(pub.status, 200); assert.ok('annex_name' in pub.json.data.settings); assert.ok('map_lat' in pub.json.data.settings);
    assert.equal((await api.call('PUT', '/api/website-settings', { body: { annex_name: 'Hacked' } })).status, 401);
    assert.equal((await R('ann', 'PUT', '/api/website-settings', { annex_name: 'Hacked' })).status, 403);
    assert.notEqual((await api.call('GET', '/api/website-settings')).json.data.settings.annex_name, 'Hacked');
  });

  test('valid changes are saved and returned', async () => {
    const r = await A('PUT', '/api/website-settings', { annex_name: 'Lakeside Annex', primary_color: '#176048', contact_phone: '+94771234567', address: '12 Lake Rd, Kandy', map_lat: '7.2906', map_lng: 80.6337 });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const s = (await api.call('GET', '/api/website-settings')).json.data.settings;
    assert.equal(s.annex_name, 'Lakeside Annex'); assert.equal(s.primary_color, '#176048');
    assert.equal(Number(s.map_lat), 7.2906); assert.equal(Number(s.map_lng), 80.6337);
  });

  test('invalid colours, coordinates, email and empty updates are rejected', async () => {
    for (const body of [{ primary_color: 'green' }, { secondary_color: '#12345' }, { map_lat: 91 }, { map_lng: -181 }, { map_lat: 'north' }, { contact_email: 'nope' }, { annex_name: 'x'.repeat(121) }]) {
      assert.equal((await A('PUT', '/api/website-settings', body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await A('PUT', '/api/website-settings', {})).status, 400);
    assert.equal((await api.call('GET', '/api/website-settings')).json.data.settings.annex_name, 'Lakeside Annex'); // unchanged
  });

  test('optional fields can be cleared with a blank value; required ones are kept', async () => {
    const r = await A('PUT', '/api/website-settings', { address: '', map_lat: '', map_lng: '', annex_name: '' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const s = r.json.data.settings;
    assert.equal(s.address, null); assert.equal(s.map_lat, null); assert.equal(s.map_lng, null);
    assert.equal(s.annex_name, 'Lakeside Annex'); // not clearable
  });
});

describe('Public room catalogue and migrations', () => {
  test('public room page endpoint only serves rooms that can be booked', async () => {
    const ok = await api.call('GET', `/api/public/rooms/${rooms.R4.id}`);
    assert.equal(ok.status, 200); assert.equal(ok.json.data.room.room_number, 'R4'); assert.equal(Number(ok.json.data.room.available_beds), 1);
    assert.equal((await api.call('GET', `/api/public/rooms/${rooms.R3.id}`)).status, 200); // 1 of 2 beds still free
    assert.equal((await api.call('GET', '/api/public/rooms/999999')).status, 404);
    assert.equal((await api.call('GET', '/api/public/rooms/abc')).status, 404);
    await A('PUT', `/api/rooms/${rooms.R4.id}`, { status: 'maintenance' });
    assert.equal((await api.call('GET', `/api/public/rooms/${rooms.R4.id}`)).status, 404);
    const list = (await api.call('GET', '/api/public/rooms')).json.data.rooms;
    assert.ok(!list.some((r) => r.room_number === 'R4'));
  });

  test('migrations are idempotent and leave an up-to-date database untouched', async () => {
    const first = await migrate();
    assert.ok(first.length >= 1);
    assert.deepEqual(await migrate(), []);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'website_settings' AND column_name IN ('map_lat','map_lng')");
    assert.equal(n, 2);
  });

  test('a database created before the map columns existed is upgraded', async () => {
    await pool.query('ALTER TABLE website_settings DROP COLUMN map_lat, DROP COLUMN map_lng');
    await pool.query("DELETE FROM schema_migrations WHERE id = '001_website_map_coordinates'");
    assert.ok((await migrate()).includes('001_website_map_coordinates'));
    assert.equal((await A('PUT', '/api/website-settings', { map_lat: 6.9271, map_lng: 79.8612 })).status, 200);
  });
});
