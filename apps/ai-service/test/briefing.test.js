// Daily briefing: the read-only queries, the new questions, their fixed replies in three languages and the follow-up buttons.
process.env.LLM_PROVIDER = 'rules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyBriefing, occupancyTonight, roomsToClean } from '../src/briefing.js';

const NOW = '2026-11-24';
const TYPES = ['President DEF', 'Deluxe Queen'];

// A fake database: the first rule whose text appears in the SQL answers. The cleaning rule is first because other queries also read "from rooms rm".
const RULES = [["st.code = 'CLEANING'", [{ n: 2 }]], ['check_in_date <= $2::date', [{ n: 3 }]], ['check_in_date = $2::date', [{ n: 1 }]],
  ['check_out_date = $2::date', [{ n: 4 }]], ['payment_status in', [{ n: 5 }]], ['from rooms rm', [{ n: 12 }]]];
function fakeDb(rules = RULES) {
  const calls = [];
  const q = async (sql, params) => {
    calls.push({ sql, params });
    for (const [needle, rows] of rules) if (sql.includes(needle)) return rows;
    throw new Error(`unexpected query: ${sql.slice(0, 80)}`);
  };
  return { q, calls };
}

test('briefing numbers: arrivals, departures, unpaid, rooms to clean and occupancy', async () => {
  const { q } = fakeDb();
  assert.deepEqual(await dailyBriefing(q, 'P1', NOW), { arrivals: 1, departures: 4, unpaid: 5, toClean: 2, occupied: 3, total: 12, pct: 25 });
});

test('briefing queries are read-only, use parameters and stay in the signed-in property', async () => {
  const { q, calls } = fakeDb();
  await dailyBriefing(q, 'P1', NOW);
  await roomsToClean(q, 'P1');
  assert.ok(calls.length >= 6);
  for (const c of calls) {
    assert.match(c.sql.trim().toLowerCase(), /^select /);
    assert.doesNotMatch(c.sql, /\b(insert|update|delete|drop|alter|truncate)\b/i);
    assert.doesNotMatch(c.sql, /P1|2026-11-24/);
    assert.equal(c.params[0], 'P1');
  }
});

test('occupancy with no rooms is 0 percent, not NaN', async () => {
  const { q } = fakeDb([['check_in_date <= $2::date', [{ n: 0 }]], ['from rooms rm', [{ n: 0 }]]]);
  assert.deepEqual(await occupancyTonight(q, 'P1', NOW), { occupied: 0, total: 0, pct: 0 });
});

test('rooms to clean gives the room number and type', async () => {
  const { q } = fakeDb([["st.code = 'CLEANING'", [{ room_number: '101', room_type: 'Standard Twin' }]]]);
  assert.deepEqual(await roomsToClean(q, 'P1'), [{ room_number: '101', room_type: 'Standard Twin' }]);
});

test('rules parser: the briefing questions', async () => {
  const { parseRules } = await import('../src/rules.js');
  const intent = (m) => parseRules(m, TYPES, NOW).intent;
  for (const m of ["today's summary", 'Today’s summary', 'daily briefing', 'give me the morning briefing', 'summary for today']) assert.equal(intent(m), 'daily_summary', m);
  for (const m of ['occupancy', 'what is the occupancy tonight', 'how full are we', 'how many rooms are booked tonight']) assert.equal(intent(m), 'occupancy', m);
  for (const m of ['rooms to clean', 'which rooms are dirty', 'dirty rooms', 'what needs cleaning', 'cleaning list']) assert.equal(intent(m), 'rooms_to_clean', m);
});

test('rules parser: existing questions are not taken over by the new ones', async () => {
  const { parseRules } = await import('../src/rules.js');
  const intent = (m) => parseRules(m, TYPES, NOW).intent;
  assert.equal(intent('arrivals today'), 'arrivals');
  assert.equal(intent('departures today'), 'departures');
  assert.equal(intent('unpaid bookings'), 'unpaid');
  assert.equal(intent('Deluxe Queen 25 to 30 Nov'), 'availability');
  assert.equal(intent('how many rooms are available 25 to 30 Nov'), 'availability');
  assert.notEqual(intent('is room 201 dirty?'), 'rooms_to_clean');
  assert.notEqual(intent('is room 201 dirty?'), 'room_task');
});

test('replies exist in English, Malay and Mandarin and show the numbers', async () => {
  const { messages } = await import('../src/messages.js');
  const data = { date: '24 Nov 2026', arrivals: 1, departures: 4, occupied: 3, total: 12, pct: 25, unpaid: 5, toClean: 2 };
  for (const lang of ['en', 'ms', 'zh']) {
    const L = messages(lang);
    const text = [L.summary(data), L.occupancyLine(data), L.cleanHeader(2), L.cleanLine({ room_number: '101', room_type: 'Standard Twin' }), L.cleanNone].join('\n');
    assert.doesNotMatch(text, /undefined|NaN/, lang);
    for (const n of ['12', '25%', '101', 'Standard Twin']) assert.ok(text.includes(n), `${lang} shows ${n}`);
    for (const k of ['daily_summary', 'occupancy', 'rooms_to_clean']) assert.ok(L.labels[k], `${lang} label ${k}`);
  }
});

test('follow-up buttons for the briefing questions', async () => {
  const { buildFollowUp } = await import('../src/followups.js');
  for (const lang of ['en', 'ms', 'zh']) {
    for (const intent of ['daily_summary', 'occupancy', 'rooms_to_clean']) {
      const f = buildFollowUp(lang, { req: { intent }, problem: null, ctx: {}, tdy: NOW });
      assert.ok(f.text && f.buttons.length >= 2, `${lang} ${intent}`);
      assert.ok(f.buttons.every((b) => b.type === 'ask' && b.label && b.message));
    }
  }
  const asks = buildFollowUp('en', { req: { intent: 'daily_summary' }, problem: null, ctx: {}, tdy: NOW }).buttons.map((b) => b.message);
  assert.deepEqual(asks, ['arrivals today', 'departures today', 'unpaid bookings', 'rooms to clean']);
});

test('whole pipeline without a database: the intent is understood and nothing is invented', async () => {
  process.env.LLM_PROVIDER = 'rules';
  const { handleChat } = await import('../src/chat.js');
  for (const [message, intent] of [["today's summary", 'daily_summary'], ['occupancy', 'occupancy'], ['rooms to clean', 'rooms_to_clean']]) {
    const r = await handleChat(message, { roomTypes: TYPES, now: NOW });
    assert.equal(r.request.intent, intent);
    assert.equal(r.data, 'none');
    assert.ok(r.followUp.buttons.length >= 2);
    assert.doesNotMatch(r.reply, /undefined|NaN/);
  }
});
