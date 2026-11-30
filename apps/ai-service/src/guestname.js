// The guest's name for a booking request. The assistant only passes the name to the New booking panel on the Dashboard:
// staff check it, add the phone number and press Save booking themselves. Nothing is booked or saved here.
// Safety, in code (whatever the model says): the name must be the staff member's own words (it has to appear in the message),
// made of letters only, short, and never a room type, a month or another date word.

const STOP = new Set([
  'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'today', 'tomorrow', 'tonight',
  'room', 'rooms', 'guest', 'guests', 'night', 'nights', 'single', 'double', 'twin', 'king', 'queen', 'suite', 'deluxe', 'standard', 'family',
  'president', 'superior', 'triple', 'from', 'to', 'until', 'till', 'on', 'at', 'the', 'a', 'an', 'and', 'with', 'me', 'us', 'him', 'her', 'them',
  'please', 'thanks', 'book', 'reserve', 'block', 'rm', 'myr', 'pax', 'adults', 'people', 'persons',
]);
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const flat = (s) => norm(s).toLowerCase().replace(/[.,]/g, '');
const NAME_RE = /^[\p{L}\p{M}'’.\- ]+$/u;
// "for Tan", "for Mr Tan", "under Siti Aminah", "guest Tan", "name Tan" (a capital letter starts the name and a letter or digit may not follow it directly; the model path also handles lower case and other languages)
const FOR_RE = /\b(?:[Ff]or|[Uu]nder|[Gg]uest|[Nn]amed?|[Ii]n the name of)\s+(\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,3})(?![\p{L}\p{N}])/u;

// Cuts the candidate at the first word that is not part of a name, then checks what is left.
function cleanName(raw, extraStop) {
  const keep = [];
  for (const w of norm(raw).split(' ').filter(Boolean)) {
    const lw = w.toLowerCase().replace(/[.,]/g, '');
    if (STOP.has(lw) || extraStop.has(lw)) break;
    keep.push(w);
  }
  const name = keep.join(' ').replace(/[.,\s]+$/, '').trim();
  if (!name || name.length < 2 || name.length > 60) return null;
  if (!NAME_RE.test(name) || !/\p{L}/u.test(name)) return null;
  if (/^(mr|mrs|ms|mdm|dr|miss)$/i.test(name.replace(/\./g, ''))) return null;
  return name;
}

// Only a booking request for dates (intent availability with wants_booking) keeps a name. Other intents are left alone
// (a booking lookup uses guest_name itself). The name comes from the model, or from "for <Name>" in the message.
export function applyGuestName(req, message, roomTypeNames = []) {
  if (req.intent !== 'availability') return req;
  if (!req.wants_booking) { req.guest_name = null; return req; }
  const extra = new Set(roomTypeNames.flatMap((n) => String(n).toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3));
  const msg = flat(message);
  let name = cleanName(req.guest_name, extra);
  if (name && !msg.includes(flat(name))) name = null;
  if (!name) { const m = String(message).match(FOR_RE); name = m ? cleanName(m[1], extra) : null; }
  req.guest_name = name;
  return req;
}
