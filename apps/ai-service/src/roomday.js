// Who is staying in one room on a chosen day. Same rules as facts.js and daylists.js: fixed read-only questions, parameters only
// ($1, $2, $3), and every query limited to the signed-in user's property. The model never writes SQL.
// The status lists below are fixed constants in this file; staff can never type into them.
import { BOOKING_COLUMNS, BOOKING_FROM } from './facts.js';

const LIST = (statuses) => statuses.map((s) => `'${s}'`).join(', ');

// Is there a room with this number in the signed-in property?
export async function roomExists(q, propertyId, roomNumber) {
  const rows = await q(`select 1 as ok from rooms rm join room_types t on t.room_type_id = rm.room_type_id join room_categories c on c.category_id = t.category_id
    where c.property_id = $1 and rm.room_number = $2 limit 1`, [propertyId, roomNumber]);
  return rows.length > 0;
}

// Bookings assigned to this room that cover the night of the chosen day (check-in on or before it, check-out after it).
// Today also lists a guest who is still checked in and leaves today. An earlier day lists guests who did stay (checked in or checked out);
// today and later days list confirmed and checked-in bookings. A booking that has no room number yet is not found here.
export function roomOn(q, propertyId, roomNumber, day, today) {
  const statuses = day < today ? ['CHECKED_IN', 'CHECKED_OUT'] : ['CONFIRMED', 'CHECKED_IN'];
  const staying = day === today
    ? `(r.check_in_date <= $3::date and r.check_out_date > $3::date or r.check_out_date = $3::date and r.status = 'CHECKED_IN')`
    : `r.check_in_date <= $3::date and r.check_out_date > $3::date`;
  return q(`select ${BOOKING_COLUMNS} ${BOOKING_FROM}
  where r.property_id = $1 and rm.room_number = $2 and r.status in (${LIST(statuses)}) and ${staying} order by r.check_in_date, r.reservation_ref limit 10`, [propertyId, roomNumber, day]);
}
