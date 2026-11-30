// "Who is staying in room 201" (today by default, or on a chosen day), and one day at a time for arrivals and departures.
process.env.LLM_PROVIDER = 'rules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomOn, roomExists } from '../src/roomday.js';

const NOW = '2026-11-24';
const TYPES = ['President DEF', 'Deluxe Queen'];
const fakeDb = (rows = []) => { const calls = []; return { calls, q: async (sql, params) => { calls.push({ sql, params }); return rows; } }; };
const statusesOf = (sql) => ((sql.match(/r\.status in \(([^)]*)\)/) || [])[1] || '').replace(/'/g, '').replace(/, /g, ',');

test('room on a day: the statuses and the stay rule depend on the day', async () => {
  const { q, calls } = fakeDb();
  await roomOn(q, 'P1', '201', NOW, NOW);
  await roomOn(q, 'P1', '201', '2026-11-25', NOW);
  await roomOn(q, 'P1', '201', '2026-11-20', NOW);
  assert.deepEqual(calls.map((c) => statusesOf(c.sql)), ['CONFIRMED,CHECKED_IN', 'CONFIRMED,CHECKED_IN', 'CHECKED_IN,CHECKED_OUT']);
  assert.match(calls[0].sql, /r\.check_out_date = \$3::date and r\.status = 'CHECKED_IN'/);
  assert.doesNotMatch(calls[1].sql, /r\.check_out_date = \$3::date and r\.status/);
  assert.doesNotMatch(calls[2].sql, /r\.check_out_date = \$3::date and r\.status/);
  assert.deepEqual(calls.map((c) => c.params), [['P1', '201', NOW], ['P1', '201', '2026-11-25'], ['P1', '201', '2026-11-20']]);
});

test('room check: true when the room is in the property, false when it is not', async () => {
  assert.equal(await roomExists(fakeDb([{ ok: 1 }]).q, 'P1', '201'), true);
  assert.equal(await roomExists(fakeDb([]).q, 'P1', '999'), false);
});

test('room queries are read-only, use parameters and stay in the signed-in property', async () => {
  const { q, calls } = fakeDb();
  await roomOn(q, 'P1', '201', '2026-12-20', NOW);
  await roomExists(q, 'P1', '201');
  for (const c of calls) {
    assert.match(c.sql.trim().toLowerCase(), /^select /);
    assert.doesNotMatch(c.sql, /\b(insert|update|delete|drop|alter|truncate)\b/i);
    assert.doesNotMatch(c.sql, /P1|201|2026-12-20/);
    assert.equal(c.params[0], 'P1');
  }
});

test('rules parser: who is staying in a room, with or without a day', async () => {
  const { parseRules } = await import('../src/rules.js');
  const p = (m) => parseRules(m, TYPES, NOW);
  const today = p('who is staying in room 201');
  assert.equal(today.intent, 'room_occupant');
  assert.equal(today.room_number, '201');
  assert.equal(today.from, null);
  const tomorrow = p('who is staying in room 201 tomorrow?');
  assert.equal(tomorrow.intent, 'room_occupant');
  assert.equal(tomorrow.from, '2026-11-25');
  const dec = p('who is in room 201 on 20 dec');
  assert.equal(dec.intent, 'room_occupant');
  assert.equal(dec.from, '2026-12-20');
  assert.equal(p('who is staying').intent, 'in_house');
});

test('rules parser: a range of days keeps both dates, so the assistant can ask for one day', async () => {
  const { parseRules } = await import('../src/rules.js');
  const r = parseRules('arrivals 20 to 25 Dec', TYPES, NOW);
  assert.equal(r.intent, 'arrivals');
  assert.equal(r.from, '2026-12-20');
  assert.equal(r.to, '2026-12-25');
});

test('replies exist in English, Malay and Mandarin', async () => {
  const { messages } = await import('../src/messages.js');
  for (const lang of ['en', 'ms', 'zh']) {
    const L = messages(lang);
    const text = [L.roomOccupantHeader('201', '25 Nov 2026'), L.roomOccupantNone('201', '25 Nov 2026'), L.noSuchRoom('999'), L.needRoomNo].join('\n');
    assert.doesNotMatch(text, /undefined|NaN/, lang);
    for (const n of ['201', '25', '999']) assert.ok(text.includes(n), `${lang} shows ${n}`);
  }
});

test('follow-up buttons for a room question', async () => {
  const { buildFollowUp } = await import('../src/followups.js');
  for (const lang of ['en', 'ms', 'zh']) {
    const f = buildFollowUp(lang, { req: { intent: 'room_occupant' }, problem: null, ctx: {}, tdy: NOW });
    assert.ok(f.text && f.buttons.length >= 2, lang);
    assert.ok(f.buttons.every((b) => b.type === 'ask' && b.label && b.message));
  }
});

test('whole pipeline without a database: the room and the day are understood', async () => {
  process.env.LLM_PROVIDER = 'rules';
  const { handleChat } = await import('../src/chat.js');
  const a = await handleChat('who is staying in room 201 tomorrow', { roomTypes: TYPES, now: NOW });
  assert.equal(a.request.intent, 'room_occupant');
  assert.equal(a.request.room_number, '201');
  assert.equal(a.request.from, '2026-11-25');
  assert.equal(a.data, 'none');
  assert.ok(a.followUp.buttons.length >= 2);
  assert.doesNotMatch(a.reply, /undefined|NaN/);
});
