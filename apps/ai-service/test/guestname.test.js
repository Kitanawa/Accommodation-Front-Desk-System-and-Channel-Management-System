// A guest name in a booking request fills the New booking panel. The name is checked in code and nothing is booked.
process.env.LLM_PROVIDER = 'rules';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGuestName } from '../src/guestname.js';

const NOW = '2026-11-24';
const TYPES = ['President DEF', 'Deluxe Queen', 'Standard Twin'];
const book = (message, guest_name = null, extra = {}) => applyGuestName({ intent: 'availability', wants_booking: true, guest_name, ...extra }, message, TYPES).guest_name;

test('a name after "for" is found in the message', () => {
  assert.equal(book('book a single room for Tan 25 to 30 Nov'), 'Tan');
  assert.equal(book('Book Deluxe Queen for Mr Tan 25-30 Nov'), 'Mr Tan');
  assert.equal(book('reserve under Siti Aminah 25 to 30 Nov'), 'Siti Aminah');
  assert.equal(book('For Tan, single room 25 to 30 Nov'), 'Tan');
  assert.equal(book('book a room, guest Lim, 25 to 30 Nov'), 'Lim');
});

test('the name stops where the rest of the request starts', () => {
  assert.equal(book('book Deluxe Queen for Tan Single room 25-30 Nov'), 'Tan');
  assert.equal(book('book for Tan from 25 Nov'), 'Tan');
});

test('room types, months and numbers are never taken as a name', () => {
  assert.equal(book('book President DEF 20 to 25 Dec'), null);
  assert.equal(book('book for President DEF 20 to 25 Dec'), null);
  assert.equal(book('book a room for November 20 to 25'), null);
  assert.equal(book('book a room for 2 guests 20 to 25 Dec'), null);
  assert.equal(book('book a room 20 to 25 Dec', 'Standard Twin'), null);
});

test('a name from the model is used only when the staff wrote it', () => {
  assert.equal(book('book a room for Siti 20 to 25 Dec', 'Siti'), 'Siti');
  assert.equal(book('book a room for siti 20 to 25 Dec', 'Siti'), 'Siti');
  assert.equal(book('book a room for Mr. Tan 20 to 25 Dec', 'Mr Tan'), 'Mr Tan');
  assert.equal(book('book a room 20 to 25 Dec', 'Ahmad'), null);
  assert.equal(book('为陈大文订一间单人房 12月20日到25日', '陈大文'), '陈大文');
});

test('names with symbols, digits or no letters are refused', () => {
  assert.equal(book('book a room for X 20 to 25 Dec', 'X'), null);
  assert.equal(book('book a room for Tan99 20 to 25 Dec', 'Tan99'), null);
  assert.equal(book('book a room 20 to 25 Dec <b>x</b>', '<b>x</b>'), null);
  assert.equal(book('book a room for Mr 20 to 25 Dec', 'Mr'), null);
  assert.equal(book(`book a room for ${'A'.repeat(70)} 20 to 25 Dec`), null);
});

test('only a booking request keeps a name; other questions are left alone', () => {
  assert.equal(applyGuestName({ intent: 'availability', wants_booking: false, guest_name: 'Tan' }, 'single room for Tan 25 to 30 Nov', TYPES).guest_name, null);
  assert.equal(applyGuestName({ intent: 'booking_lookup', wants_booking: false, guest_name: 'Siti' }, 'booking for Siti', TYPES).guest_name, 'Siti');
  assert.equal(applyGuestName({ intent: 'unknown', wants_booking: false, guest_name: null }, 'hello', TYPES).guest_name, null);
});

test('a room-type word is not filled as a surname (the limit of this check)', () => {
  assert.equal(book('book a room for King 20 to 25 Dec'), null);
});

test('rules parser: "make a booking" with dates is a booking request, not a booking lookup', async () => {
  const { parseRules } = await import('../src/rules.js');
  const r = parseRules('make a booking for Tan 25 to 30 Nov, Deluxe Queen', TYPES, NOW);
  assert.equal(r.intent, 'availability');
  assert.equal(r.wants_booking, true);
  const lookup = parseRules('bookings for Tan', TYPES, NOW);
  assert.equal(lookup.intent, 'booking_lookup');
  assert.equal(lookup.guest_name, 'Tan');
});

test('whole pipeline (rules mode): the page action and the follow-up button carry the name', async () => {
  process.env.LLM_PROVIDER = 'rules';
  const { handleChat } = await import('../src/chat.js');
  const r = await handleChat('book Deluxe Queen for Tan 25 to 30 Nov', { roomTypes: TYPES, now: NOW });
  assert.equal(r.request.intent, 'availability');
  assert.equal(r.request.guest_name, 'Tan');
  assert.deepEqual(r.action, { type: 'select_stay', room_type: 'Deluxe Queen', from: '2026-11-25', to: '2026-11-30', guest_name: 'Tan' });
  assert.equal(r.followUp.buttons[0].guest_name, 'Tan');
  assert.match(r.reply, /cannot make bookings/);
  const plain = await handleChat('Deluxe Queen 25 to 30 Nov', { roomTypes: TYPES, now: NOW });
  assert.equal('guest_name' in plain.action, false);
});
