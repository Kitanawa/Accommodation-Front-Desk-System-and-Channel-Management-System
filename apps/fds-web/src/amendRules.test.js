import test from 'node:test'
import assert from 'node:assert/strict'
import { amendStay, typeProblem } from './amendRules.js'
import { planBookingChanges } from './serverStore.js'

const rooms = [
  { id: 'a', name: 'Classic', stock: 2, guests: 2, rate: 100 },
  { id: 'b', name: 'Deluxe', stock: 1, guests: 3, rate: 200, pricing: { baseRate: 200, remark: '', rules: [{ type: 'Specific Date', dates: ['2026-12-02'], rate: 250, prior: 1, remark: 'Peak' }] } },
  { id: 'c', name: 'Draft Suite', stock: 1, guests: 4, rate: 300, publication: 'Draft' },
  { id: 'd', name: 'Single', stock: 2, guests: 1, rate: 60 },
]
const b = { id: 'B1', room: 'a', start: '2026-12-01', end: '2026-12-03', quantity: 1, guests: 2, total: 200, status: 'Upcoming', roomNumbers: ['201'], charges: [], payments: [], guest: { name: 'Ann', phone: '1' } }
const ctx = { rooms, bookings: [b], cleaning: {}, today: '2026-11-24' }
const stay = { start: b.start, end: b.end }

test('an upgrade reprices every night, clears the room number and keeps a record', () => {
  const next = amendStay(b, { ...stay, room: 'b' }, ctx)
  assert.deepEqual([next.room, next.total, next.roomNumbers], ['b', 450, []])
  assert.deepEqual(next.roomTypeChanges, [{ date: '2026-11-24', from: 'Classic', to: 'Deluxe' }])
  assert.equal(b.room, 'a')
})
test('a full, unpublished or too small room type is refused', () => {
  const other = { ...b, id: 'B2', room: 'b', start: '2026-12-02', end: '2026-12-04' }
  const full = { ...ctx, bookings: [b, other] }
  assert.throws(() => amendStay(b, { ...stay, room: 'b' }, full), /not enough rooms/)
  assert.equal(amendStay(b, { start: '2026-11-30', end: '2026-12-02', room: 'b' }, full).room, 'b')
  assert.throws(() => amendStay(b, { ...stay, room: 'c' }, ctx), /not on sale/)
  assert.throws(() => amendStay(b, { ...stay, room: 'd' }, ctx), /up to 1 guests/)
  assert.throws(() => amendStay(b, { ...stay, room: 'x' }, ctx), /Choose a room type/)
  assert.equal(typeProblem(b, rooms[0], b.start, b.end, ctx), '')
})
test('the booking does not count against itself when only the dates change', () => {
  const one = { ...b, room: 'b', roomNumbers: ['301'], total: 450 }
  const next = amendStay(one, { start: '2026-12-02', end: '2026-12-04' }, { ...ctx, bookings: [one] })
  assert.deepEqual([next.start, next.end, next.total, next.roomTypeChanges], ['2026-12-02', '2026-12-04', 450, undefined])
})
test('checked-in stays, unchanged stays and past dates are refused; a late arrival keeps its check-in date', () => {
  assert.throws(() => amendStay({ ...b, status: 'Checked-in' }, { ...stay, room: 'b' }, ctx), /not checked in/)
  assert.throws(() => amendStay(b, stay, ctx), /Change the dates or the room type/)
  assert.throws(() => amendStay(b, { start: '2026-11-20', end: b.end }, ctx), /valid future/)
  assert.throws(() => amendStay(b, { start: b.end, end: b.start, room: 'b' }, ctx), /valid future/)
  assert.throws(() => amendStay(b, { start: '', end: b.end, room: 'b' }, ctx), /valid future/)
  assert.throws(() => amendStay(b, { start: b.start, end: '9999-12-01', room: 'b' }, ctx), /valid future/)
  assert.equal(amendStay(b, { ...stay, room: 'b' }, { ...ctx, today: '2026-12-02' }).room, 'b')
})
test('a cheaper type is refused when the guest already paid more than its total', () => {
  const paid = { ...b, guests: 1, payments: [{ id: 'p', method: 'Cash', amountCents: 23200 }] }
  assert.throws(() => amendStay(paid, { ...stay, room: 'd' }, { ...ctx, bookings: [paid] }), /already paid more/)
  assert.equal(amendStay(paid, { ...stay, room: 'b' }, { ...ctx, bookings: [paid] }).total, 450)
})
test('Database mode sends an upgrade as one PATCH with the new room type', () => {
  const calls = planBookingChanges(b, amendStay(b, { ...stay, room: 'b' }, ctx), rooms)
  assert.deepEqual(calls.map(c => [c[1].method, c[0], JSON.parse(c[1].body)]), [['PATCH', '/api/reservations/B1', { check_in: b.start, check_out: b.end, room_type_id: 'b' }]])
})
