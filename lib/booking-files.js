// Files and extra charges on a booking request. Files live in the private bucket "booking-files"
// and belong to a booking group (bookings.group_code), so one upload covers every area in the request.
//  purpose "layout"         — the customer's event layout / design files
//  purpose "price_approval" — marketing's document supporting a price below the price list (staff only)
export const BOOKING_BUCKET = "booking-files";
const LINK_SECONDS = 600;

// { [group_code]: [{ id, filename, mime, size_bytes, created_at, purpose, uploaded_by_name, url }] }
export async function filesForGroups(db, groupCodes, purposes = ["layout"]) {
  const codes = [...new Set((groupCodes || []).filter(Boolean))];
  const out = {};
  if (!codes.length) return out;
  const { data: rows } = await db.from("booking_files")
    .select("id, group_code, path, filename, mime, size_bytes, created_at, purpose, uploaded_by_name")
    .in("group_code", codes).in("purpose", purposes).order("created_at", { ascending: true });
  const list = rows || [];
  let links = [];
  if (list.length) {
    const { data } = await db.storage.from(BOOKING_BUCKET).createSignedUrls(list.map((r) => r.path), LINK_SECONDS);
    links = data || [];
  }
  list.forEach((r, i) => {
    (out[r.group_code] ||= []).push({
      id: r.id, filename: r.filename, mime: r.mime, size_bytes: r.size_bytes, created_at: r.created_at,
      purpose: r.purpose || "layout", uploaded_by_name: r.uploaded_by_name || null,
      url: links[i]?.signedUrl || null,
    });
  });
  return out;
}

// { [group_code]: [{ id, kind, label, billing, amount }] }
export async function chargesForGroups(db, groupCodes) {
  const codes = [...new Set((groupCodes || []).filter(Boolean))];
  const out = {};
  if (!codes.length) return out;
  const { data } = await db.from("booking_charges").select("id, group_code, kind, label, billing, amount, created_by_name, created_at")
    .in("group_code", codes).order("created_at", { ascending: true });
  for (const c of data || []) (out[c.group_code] ||= []).push({ ...c, amount: Number(c.amount || 0) });
  return out;
}

// Adds `files` (customer's layout files) to each booking row.
// With { staff: true } it also adds `price_files` and the group's `charges`.
export async function withFiles(db, bookings, opts = {}) {
  const list = bookings || [];
  const codes = list.map((b) => b.group_code || b.ref_code);
  const files = await filesForGroups(db, codes, opts.staff ? ["layout", "price_approval"] : ["layout"]);
  const charges = opts.staff ? await chargesForGroups(db, codes) : {};
  return list.map((b) => {
    const g = b.group_code || b.ref_code;
    const all = files[g] || [];
    const row = { ...b, files: all.filter((f) => f.purpose === "layout") };
    if (opts.staff) {
      row.price_files = all.filter((f) => f.purpose === "price_approval");
      row.charges = charges[g] || [];
      const list = Number(b.list_area_fee ?? b.total_area_fee ?? 0);
      row.list_area_fee = list;
      row.below_list = Number(b.total_area_fee || 0) < list;
    }
    return row;
  });
}
