// Amend a reservation before check-in: change the dates and/or the room type (for example an upgrade). No React here, so it can be tested with node --test.
// In Database mode the server repeats these checks and sets the final price (PATCH /api/reservations/:id).
import { statusOf, stayNights, folioTotals } from './bookingRules.js'
import { inventoryAt } from './inventoryRules.js'
import { stayPrice } from './pricingRules.js'
import { isBookable } from './roomManagementRules.js'

const nightsOf = (start, end) => Array.from({ length: Math.max(0, stayNights(start, end)) }, (_, i) => new Date(Date.parse(start + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10))

// Dates this booking can be amended to. A guest who arrives late keeps the original check-in date, so only a changed date must not be in the past.
export const validStay = (b, start, end, today) => !!b && !!start && !!end && end > start && end > today && (start === b.start || start >= today) && stayNights(start, end) <= 365

// Why this booking cannot be in this room type for these dates, or '' when it can.
export function typeProblem(b, room, start, end, { rooms, bookings, cleaning = {} }) {
  if (room.id !== b.room && !isBookable(room)) return 'not on sale'
  if (Number(b.guests) > room.guests * b.quantity) return `up to ${room.guests * b.quantity} guests`
  if (nightsOf(start, end).some(day => inventoryAt(room, day, bookings, cleaning, rooms, b.id).remaining < b.quantity)) return 'not enough rooms'
  return ''
}

// Returns the amended booking, or throws an Error with a message for the staff member.
export function amendStay(b, { start, end, room: typeId = b.room }, ctx) {
  const { rooms, today } = ctx
  if (statusOf(b) !== 'Upcoming') throw new Error('Only a reservation that is not checked in yet can be amended.')
  const room = rooms.find(r => r.id === typeId), from = rooms.find(r => r.id === b.room)
  if (!room) throw new Error('Choose a room type.')
  if (!validStay(b, start, end, today)) throw new Error('Choose a valid future stay.')
  const typeChange = typeId !== b.room
  if (!typeChange && start === b.start && end === b.end) throw new Error('Change the dates or the room type first.')
  const problem = typeProblem(b, room, start, end, ctx)
  if (problem === 'not enough rooms') throw new Error('There are not enough rooms for these dates.')
  if (problem) throw new Error(`${room.name} cannot be used for this booking: ${problem}.`)
  const next = { ...b, room: typeId, start, end, total: stayPrice(room, start, end, b.quantity), roomNumbers: [], roomNumber: undefined, allocations: undefined }
  if (!typeChange) return next
  const { paid, charges } = folioTotals(next)
  if (paid > charges) throw new Error('The guest has already paid more than the new total. Refund the difference before changing to this room type.')
  return { ...next, roomTypeChanges: [...(b.roomTypeChanges || []), { date: today, from: from?.name || b.room, to: room.name }] }
}
