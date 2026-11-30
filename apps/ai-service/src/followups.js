// Follow-up question and page action for every reply. Fixed text only: the model never writes these.
// followUp = one relevant next question (client request: "would you like to book?") plus buttons.
//   button type 'select_stay': the page opens a new booking on the dashboard with these dates (staff still check it and press Save booking; nothing is booked).
//   button type 'ask': the popup sends this English question again, with the reply language forced to the current one.
// action = the same select_stay instruction, sent automatically when an availability question can be answered.
// The Malay and Mandarin wording was drafted by AI and needs a native reader.

const T = {
  en: {
    book: 'Would you like to book it? I can open a new booking on the dashboard with these dates, and you check it and press Save booking.',
    none: 'Would you like to try other dates or another room type?',
    roomInfo: 'Would you like to check availability for a stay? For example: 25-30 Nov.',
    lookupOne: 'Would you like to look up one of these bookings? Type its reference (for example R-ABC123) or the guest name.',
    lookupAnother: 'Would you like to look up another booking? Type its reference (for example R-ABC123) or the guest name.',
    cancelQ: 'Would you like to check whether this booking can be cancelled?',
    generic: 'Would you like to check room availability? For example: 25-30 Nov.',
    select: 'Select these dates', arrivals: 'Arrivals today', departures: 'Departures today', unpaid: 'Unpaid bookings', capacity: 'Room capacity', cancelBtn: 'Can it be cancelled?',
    toClean: 'Rooms to clean', summaryBtn: 'Today’s summary', more: 'Choose one below for more detail.', inHouseBtn: 'Who is staying',
  },
  ms: {
    book: 'Adakah anda mahu menempahnya? Saya boleh membuka tempahan baharu di papan pemuka dengan tarikh ini, dan anda semak lalu tekan Save booking.',
    none: 'Adakah anda mahu mencuba tarikh lain atau jenis bilik lain?',
    roomInfo: 'Adakah anda mahu menyemak ketersediaan untuk satu penginapan? Contoh: 25-30 Nov.',
    lookupOne: 'Adakah anda mahu menyemak salah satu tempahan ini? Taip rujukan tempahan (contoh R-ABC123) atau nama tetamu.',
    lookupAnother: 'Adakah anda mahu menyemak tempahan lain? Taip rujukan tempahan (contoh R-ABC123) atau nama tetamu.',
    cancelQ: 'Adakah anda mahu menyemak sama ada tempahan ini boleh dibatalkan?',
    generic: 'Adakah anda mahu menyemak ketersediaan bilik? Contoh: 25-30 Nov.',
    select: 'Pilih tarikh ini', arrivals: 'Ketibaan hari ini', departures: 'Daftar keluar hari ini', unpaid: 'Tempahan belum dibayar', capacity: 'Kapasiti bilik', cancelBtn: 'Boleh dibatalkan?',
    toClean: 'Bilik untuk dibersihkan', summaryBtn: 'Ringkasan hari ini', more: 'Pilih salah satu di bawah untuk butiran lanjut.', inHouseBtn: 'Siapa yang menginap',
  },
  zh: {
    book: '需要预订吗？我可以在仪表板上用这些日期打开新预订，由您检查后按 Save booking。',
    none: '要试试其他日期或其他房型吗？',
    roomInfo: '要查询某段住宿的空房情况吗？例如：25-30 Nov。',
    lookupOne: '要查询其中一个预订吗？请输入预订编号（例如 R-ABC123）或客人姓名。',
    lookupAnother: '要查询其他预订吗？请输入预订编号（例如 R-ABC123）或客人姓名。',
    cancelQ: '要查看这个预订是否可以取消吗？',
    generic: '要查询房间空房情况吗？例如：25-30 Nov。',
    select: '选择这些日期', arrivals: '今天入住', departures: '今天退房', unpaid: '未付款预订', capacity: '房间容量', cancelBtn: '可以取消吗？',
    toClean: '待清洁房间', summaryBtn: '今日概览', more: '请选择下方的一项查看详细信息。', inHouseBtn: '在住客人',
  },
};

const ask = (label, message) => ({ type: 'ask', label, message });
const stay = (room_type, req) => ({ type: 'select_stay', room_type, from: req.from, to: req.to, ...(req.guest_name ? { guest_name: req.guest_name } : {}) });

// The page action: select the stay (check-out day not counted) when an availability question can be answered.
// ctx.bookable = room types the database says can be booked (undefined when no data was read).
export function buildAction({ req, problem, ctx = {}, tdy }) {
  if (problem || req.intent !== 'availability' || !req.from || !req.to || req.from < tdy) return null;
  if (ctx.bookable) {
    if (req.room_type) return ctx.bookable.includes(req.room_type) ? stay(req.room_type, req) : null;
    return ctx.bookable.length ? stay(null, req) : null;
  }
  return stay(req.room_type || null, req); // no data read: the page checks with the data it has
}

export function buildFollowUp(lang, { req, problem, ctx = {}, tdy }) {
  const t = T[lang] || T.en;
  const generic = { text: t.generic, buttons: [ask(t.arrivals, 'arrivals today'), ask(t.unpaid, 'unpaid bookings')] };
  if (problem) return generic;
  switch (req.intent) {
    case 'availability': {
      if (!req.from || !req.to || req.from < tdy) return generic;
      let types;
      if (ctx.bookable) {
        if (req.room_type ? !ctx.bookable.includes(req.room_type) : ctx.bookable.length === 0) return { text: t.none, buttons: [ask(t.capacity, 'how many people can each room type fit')] };
        types = req.room_type ? [req.room_type] : ctx.bookable.slice(0, 4);
      } else types = [req.room_type || null];
      return { text: t.book, buttons: types.map((n) => ({ ...stay(n, req), label: types.length === 1 ? t.select : n })) };
    }
    case 'room_info': return { text: t.roomInfo, buttons: [] };
    case 'arrivals': return { text: t.lookupOne, buttons: [ask(t.departures, 'departures today'), ask(t.unpaid, 'unpaid bookings')] };
    case 'departures': return { text: t.lookupOne, buttons: [ask(t.arrivals, 'arrivals today'), ask(t.unpaid, 'unpaid bookings')] };
    case 'unpaid': return { text: t.lookupOne, buttons: [ask(t.arrivals, 'arrivals today'), ask(t.departures, 'departures today')] };
    case 'booking_lookup':
      return req.booking_ref ? { text: t.cancelQ, buttons: [ask(t.cancelBtn, `Can ${req.booking_ref} be cancelled?`)] } : { text: t.lookupAnother, buttons: [] };
    case 'cancel_check': return { text: t.lookupAnother, buttons: [] };
    case 'daily_summary': return { text: t.more, buttons: [ask(t.arrivals, 'arrivals today'), ask(t.departures, 'departures today'), ask(t.unpaid, 'unpaid bookings'), ask(t.toClean, 'rooms to clean')] };
    case 'occupancy': return { text: t.more, buttons: [ask(t.summaryBtn, "today's summary"), ask(t.toClean, 'rooms to clean')] };
    case 'rooms_to_clean': return { text: t.more, buttons: [ask(t.summaryBtn, "today's summary"), ask(t.arrivals, 'arrivals today')] };
    case 'in_house': return { text: t.more, buttons: [ask(t.arrivals, 'arrivals today'), ask(t.departures, 'departures today'), ask(t.summaryBtn, "today's summary")] };
    case 'room_occupant': return { text: t.more, buttons: [ask(t.inHouseBtn, 'who is staying'), ask(t.summaryBtn, "today's summary")] };
    default: return generic;
  }
}
