// Contract documents an applicant says they can prepare (ticked on the sign-up form).
// Stored in members.doc_checklist as { items: { <key>: true, ... } }.
// Older rows may still hold { contractDocsReady: true|false }.
export const CHECKLIST_KEYS = ["id_card", "house_reg", "company_cert", "poa", "pp20"];

export function cleanChecklist(raw) {
  const items = {};
  const src = raw && typeof raw === "object" && raw.items && typeof raw.items === "object" ? raw.items : {};
  for (const k of CHECKLIST_KEYS) if (src[k] === true) items[k] = true;
  return { items };
}
