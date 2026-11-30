// Arrivals and departures for any single day, and the list of guests in the house now.
process.env.LLM_PROVIDER = 'rules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivalsOn, departuresOn, inHouse } from '../src/daylists.js';

const NOW = '2026-11-24';
const TYPES = ['President DEF', 'Deluxe Queen'];
const fakeDb = () => { const calls = []; return { calls, q: async (sql, params) => { calls.push({ sql, params }); return []; } }; };
const statusesOf = (sql) => (sql.match(/r\.status (?:in \(([^)]*)\)|= '([A-Z_]+)')/) || []).slice(1).filter(Boolean).join(',').replace(/'/g, '').replace(/, /g, ',');

test('arrivals: the statuses depend on whether the day is today, later or earlier', async () => {
  const { q, calls } = fakeDb();
  await arrivalsOn(q, 'P1', NOW, NOW);
  await arrivalsOn(q, 'P1', '2026-11-25', NOW);
  await arrivalsOn(q, 'P1', '2026-11-20', NOW);
  assert.deepEqual(calls.map((c) => statusesOf(c.sql)), ['CONFIRMED,CHECKED_IN', 'CONFIRMED', 'CHECKED_IN,CHECKED_OUT']);
  assert.deepEqual(calls.map((c) => c.params), [['P1', NOW], ['P1', '2026-11-25'], ['P1', '2026-11-20']]);
  for (const c of calls) assert.match(c.sql, /r\.check_in_date = \$2::date/);
});

test('departures: the statuses depend on whether the day is later or not', async () => {
  const { q, calls } = fakeDb();
  await departuresOn(q, 'P1', NOW, NOW);
  await departuresOn(q, 'P1', '2026-11-25', NOW);
  await departuresOn(q, 'P1', '2026-11-20', NOW);
  assert.deepEqual(calls.map((c) => statusesOf(c.sql)), ['CHECKED_IN,CHECKED_OUT', 'CONFIRMED,CHECKED_IN', 'CHECKED_IN,CHECKED_OUT']);
  for (const c of calls) assert.match(c.sql, /r\.check_out_date = \$2::date/);
});

test('in house: only checked-in bookings of the signed-in property', async () => {
  const { q, calls } = fakeDb();
  await inHouse(q, 'P1');
  assert.equal(statusesOf(calls[0].sql), 'CHECKED_IN');
  assert.deepEqual(calls[0].params, ['P1']);
});

test('day queries are read-only, use parameters and stay in the signed-in property', async () => {
  const { q, calls } = fakeDb();
  await arrivalsOn(q, 'P1', '2026-12-20', NOW);
  await departuresOn(q, 'P1', '2026-12-20', NOW);
  await inHouse(q, 'P1');
  for (const c of calls) {
    assert.match(c.sql.trim().toLowerCase(), /^select /);
    assert.doesNotMatch(c.sql, /\b(insert|update|delete|drop|alter|truncate)\b/i);
    assert.doesNotMatch(c.sql, /P1|2026-12-20/);
    assert.equal(c.params[0], 'P1');
  }
});

test('rules parser: arrivals and departures on another day', async () => {
  const { parseRules } = await import('../src/rules.js');
  const p = (m) => parseRules(m, TYPES, NOW);
  assert.equal(p('arrivals today').intent, 'arrivals');
  assert.equal(p('arrivals today').from, null);
  for (const m of ["tomorrow's arrivals", 'arrivals tomorrow', 'who is arriving tomorrow']) {
    const r = p(m);
    assert.equal(r.intent, 'arrivals', m);
    assert.equal(r.from, '2026-11-25', m);
  }
  assert.equal(p('arrivals yesterday').from, '2026-11-23');
  const dec = p('20 dec arrivals');
  assert.equal(dec.intent, 'arrivals');
  assert.equal(dec.from, '2026-12-20');
  for (const m of ["tomorrow's departures", 'departures tomorrow', 'who is leaving tomorrow']) {
    const r = p(m);
    assert.equal(r.intent, 'departures', m);
    assert.equal(r.from, '2026-11-25', m);
  }
  assert.equal(p('departures on 20 dec').from, '2026-12-20');
});

test('rules parser: who is staying, and what is not taken over', async () => {
  const { parseRules } = await import('../src/rules.js');
  const intent = (m) => parseRules(m, TYPES, NOW).intent;
  for (const m of ['who is staying', 'who is staying now', 'which guests are checked in', 'in-house guests', 'current guests']) assert.equal(intent(m), 'in_house', m);
  assert.equal(intent('who is staying in room 201'), 'room_occupant');
  assert.equal(intent('arrival 25 nov departure 30 nov'), 'availability');
  assert.equal(intent('Deluxe Queen 25 to 30 Nov'), 'availability');
  assert.equal(intent('occupancy'), 'occupancy');
  assert.equal(intent('unpaid bookings'), 'unpaid');
});

test('replies exist in English, Malay and Mandarin', async () => {
  const { messages } = await import('../src/messages.js');
  for (const lang of ['en', 'ms', 'zh']) {
    const L = messages(lang);
    const text = [L.arrivalsOnHeader(2, '25 Nov 2026'), L.arrivalsOnNone('25 Nov 2026'), L.departuresOnHeader(3, '25 Nov 2026'), L.departuresOnNone('25 Nov 2026'),
      L.inHouseHeader(4), L.inHouseNone, L.oneDate()].join('\n');
    assert.doesNotMatch(text, /undefined|NaN/, lang);
    for (const n of ['25', '2', '3', '4']) assert.ok(text.includes(n), `${lang} shows ${n}`);
    assert.ok(L.labels.in_house, `${lang} label`);
  }
});

test('follow-up buttons for the in-house list', async () => {
  const { buildFollowUp } = await import('../src/followups.js');
  for (const lang of ['en', 'ms', 'zh']) {
    const f = buildFollowUp(lang, { req: { intent: 'in_house' }, problem: null, ctx: {}, tdy: NOW });
    assert.ok(f.text && f.buttons.length >= 2, lang);
    assert.ok(f.buttons.every((b) => b.type === 'ask' && b.label && b.message));
  }
});

test('whole pipeline without a database: the day is understood and nothing is invented', async () => {
  process.env.LLM_PROVIDER = 'rules';
  const { handleChat } = await import('../src/chat.js');
  const a = await handleChat("tomorrow's arrivals", { roomTypes: TYPES, now: NOW });
  assert.equal(a.request.intent, 'arrivals');
  assert.equal(a.request.from, '2026-11-25');
  assert.equal(a.data, 'none');
  const h = await handleChat('who is staying', { roomTypes: TYPES, now: NOW });
  assert.equal(h.request.intent, 'in_house');
  assert.ok(h.followUp.buttons.length >= 2);
  assert.doesNotMatch(`${a.reply}${h.reply}`, /undefined|NaN/);
});
