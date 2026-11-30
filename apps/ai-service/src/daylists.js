// Bookings for one chosen day, and the guests who are in the house now. Same rules as facts.js: fixed read-only questions,
// parameters only ($1, $2), and every query limited to the signed-in user's property. The model never writes SQL.
// The status lists below are fixed constants in this file; staff can never type into them.
import { BOOKING_COLUMNS, BOOKING_FROM } from './facts.js';

const LIST = (statuses) => statuses.map((s) => `'${s}'`).join(', ');

// Arrivals on one day. Today: confirmed bookings and guests already checked in. A later day: confirmed bookings (expected).
// An earlier day: guests who did arrive (checked in, or already checked out).
export function arrivalsOn(q, propertyId, day, today) {
  const statuses = day === today ? ['CONFIRMED', 'CHECKED_IN'] : day > today ? ['CONFIRMED'] : ['CHECKED_IN', 'CHECKED_OUT'];
  return q(`select ${BOOKING_COLUMNS} ${BOOKING_FROM}
  where r.property_id = $1 and r.check_in_date = $2::date and r.status in (${LIST(statuses)}) order by r.reservation_ref limit 20`, [propertyId, day]);
}

// Departures on one day. Today and earlier days: guests checked in or already checked out. A later day: confirmed or checked-in bookings (expected).
export function departuresOn(q, propertyId, day, today) {
  const statuses = day > today ? ['CONFIRMED', 'CHECKED_IN'] : ['CHECKED_IN', 'CHECKED_OUT'];
  return q(`select ${BOOKING_COLUMNS} ${BOOKING_FROM}
  where r.property_id = $1 and r.check_out_date = $2::date and r.status in (${LIST(statuses)}) order by r.reservation_ref limit 20`, [propertyId, day]);
}

// Who is staying right now: bookings whose status is CHECKED_IN (confirmed bookings that have not arrived yet are not counted).
export const inHouse = (q, propertyId) => q(`select ${BOOKING_COLUMNS} ${BOOKING_FROM}
  where r.property_id = $1 and r.status = 'CHECKED_IN' order by rm.room_number, r.reservation_ref limit 30`, [propertyId]);
