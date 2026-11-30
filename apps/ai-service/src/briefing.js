// Today's briefing for the staff assistant: fixed, read-only questions, like facts.js. The model never writes SQL.
// Parameters only ($1, $2), and every query is limited to the signed-in user's property.
// Only columns that db/create_readonly_role.sql already grants are used (reservations, reservation_rooms, rooms, room_statuses,
// room_types and room_categories), so no new database right is needed.
// Counts follow the same rules as the lists in facts.js (one row per reserved room), so a count and its list agree.

const ROOMS_OF_PROPERTY = `from rooms rm join room_types t on t.room_type_id = rm.room_type_id join room_categories c on c.category_id = t.category_id`;
const TO_CLEAN = `${ROOMS_OF_PROPERTY} join room_statuses st on st.status_id = rm.status_id where c.property_id = $1 and st.code = 'CLEANING'`;

// Rooms booked tonight: confirmed or checked-in reservations whose stay covers tonight (the check-out day does not count), one per reserved room.
// "All rooms" means every physical room of the property, including rooms that are dirty or out of order.
export async function occupancyTonight(q, propertyId, today) {
  const [booked] = await q(`select count(*)::int as n from reservation_rooms rr join reservations r on r.reservation_id = rr.reservation_id
    where r.property_id = $1 and r.status in ('CONFIRMED', 'CHECKED_IN') and r.check_in_date <= $2::date and r.check_out_date > $2::date`, [propertyId, today]);
  const [all] = await q(`select count(*)::int as n ${ROOMS_OF_PROPERTY} where c.property_id = $1`, [propertyId]);
  const occupied = booked?.n || 0, total = all?.n || 0;
  return { occupied, total, pct: total ? Math.round((occupied * 100) / total) : 0 };
}

// Rooms the Housekeeping page shows as Dirty or Cleaning (rooms.status_id = CLEANING). The assistant cannot read the task table,
// so it lists the room number and type only.
export const roomsToClean = (q, propertyId) => q(`select rm.room_number, t.name as room_type ${TO_CLEAN} order by rm.room_number limit 50`, [propertyId]);

// The numbers for "today's summary".
export async function dailyBriefing(q, propertyId, today) {
  const [arrivals, departures, unpaid, toClean, occupancy] = await Promise.all([
    q(`select count(*)::int as n from reservations r join reservation_rooms rr on rr.reservation_id = r.reservation_id
      where r.property_id = $1 and r.check_in_date = $2::date and r.status in ('CONFIRMED', 'CHECKED_IN')`, [propertyId, today]),
    q(`select count(*)::int as n from reservations r join reservation_rooms rr on rr.reservation_id = r.reservation_id
      where r.property_id = $1 and r.check_out_date = $2::date and r.status in ('CHECKED_IN', 'CHECKED_OUT')`, [propertyId, today]),
    q(`select count(*)::int as n from reservations r
      where r.property_id = $1 and r.status in ('CONFIRMED', 'CHECKED_IN') and r.payment_status in ('UNPAID', 'PARTIAL')`, [propertyId]),
    q(`select count(*)::int as n ${TO_CLEAN}`, [propertyId]),
    occupancyTonight(q, propertyId, today),
  ]);
  return { arrivals: arrivals[0]?.n || 0, departures: departures[0]?.n || 0, unpaid: unpaid[0]?.n || 0, toClean: toClean[0]?.n || 0, ...occupancy };
}
