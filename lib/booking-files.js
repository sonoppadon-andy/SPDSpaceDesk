// Event layout / design files a member attaches to a booking request (private bucket "booking-files").
// Files belong to a booking group (bookings.group_code), so one upload covers every area in the request.
export const BOOKING_BUCKET = "booking-files";
const LINK_SECONDS = 600;

// { [group_code]: [{ id, filename, mime, size_bytes, created_at, url }] }
export async function filesForGroups(db, groupCodes) {
  const codes = [...new Set((groupCodes || []).filter(Boolean))];
  const out = {};
  if (!codes.length) return out;
  const { data: rows } = await db.from("booking_files")
    .select("id, group_code, path, filename, mime, size_bytes, created_at")
    .in("group_code", codes).order("created_at", { ascending: true });
  const list = rows || [];
  let links = [];
  if (list.length) {
    const { data } = await db.storage.from(BOOKING_BUCKET).createSignedUrls(list.map((r) => r.path), LINK_SECONDS);
    links = data || [];
  }
  list.forEach((r, i) => {
    (out[r.group_code] ||= []).push({
      id: r.id, filename: r.filename, mime: r.mime, size_bytes: r.size_bytes, created_at: r.created_at,
      url: links[i]?.signedUrl || null,
    });
  });
  return out;
}

// Adds `files` (from the booking's group) to each booking row.
export async function withFiles(db, bookings) {
  const map = await filesForGroups(db, (bookings || []).map((b) => b.group_code || b.ref_code));
  return (bookings || []).map((b) => ({ ...b, files: map[b.group_code || b.ref_code] || [] }));
}
