// Shared by the sign-up form (index), the applicant status page and the member page.
//  - CHECKLIST / renderChecklist / readChecklist: contract documents the applicant can prepare
//  - filePicker: lets the user add files several times, shows them, and remove any before upload
//  - uploadAll: uploads files one by one through /api/member/docs (or /api/applicant/docs)
// Limits match the server (lib/handlers/member-docs.js): PDF, JPG, PNG, up to 10 MB per file.

export const MIMES = ["application/pdf", "image/jpeg", "image/png"];
export const MAX_BYTES = 10 * 1024 * 1024;
export const DOC_LABEL = { bank_copy: "สำเนาบัญชีธนาคาร", contract_doc: "เอกสารประกอบสัญญา" };

export const CHECKLIST = [
  { group: "แบบบุคคล", items: [
    ["id_card", "สำเนาบัตรประชาชนของผู้มีอำนาจลงนาม"],
    ["house_reg", "สำเนาทะเบียนบ้านของผู้มีอำนาจลงนาม"],
  ] },
  { group: "แบบบริษัท", items: [
    ["company_cert", "สำเนาหนังสือรับรองของบริษัท"],
    ["poa", "หนังสือมอบอำนาจ กรณีให้ผู้อื่นทำสัญญาแทน"],
    ["pp20", "ภ.พ. 20"],
  ] },
];

const CSS = `
.dl-group{font-size:13px;font-weight:600;color:var(--ink,var(--ci-ink,#202B49));margin:14px 0 2px}
.dl-check{display:flex;gap:10px;align-items:flex-start;margin:6px 0;font-size:14px;color:var(--ink,var(--ci-ink,#202B49));cursor:pointer}
.dl-check input{margin-top:5px;accent-color:#C5A153;flex:none}
.dl-drop{border:1px dashed var(--line,var(--ci-line,#BCBEBF));border-radius:6px;padding:14px;margin-top:8px}
.dl-drop input[type=file]{max-width:100%;font-size:14px}
.dl-picked{list-style:none;margin:10px 0 0;padding:0}
.dl-picked:empty{display:none}
.dl-picked li{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line,var(--ci-line,#BCBEBF));font-size:14px}
.dl-picked .dl-name{flex:1;min-width:0;overflow-wrap:anywhere}
.dl-picked .dl-size{color:var(--muted,var(--ci-muted,#5F6670));font-size:12px;white-space:nowrap}
.dl-remove{background:none;border:1px solid var(--line,var(--ci-line,#BCBEBF));border-radius:6px;padding:2px 10px;font:inherit;font-size:13px;color:#8C2F2F;cursor:pointer;flex:none}
.dl-remove:hover{border-color:#8C2F2F}
.dl-remove:focus-visible{outline:2px solid #C5A153;outline-offset:2px}
`;
let styled = false;
function injectStyle() {
  if (styled) return;
  styled = true;
  const s = document.createElement("style");
  s.textContent = CSS;
  document.head.appendChild(s);
}

export const fmtSize = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";

export function checkFile(f) {
  if (!MIMES.includes(f.type)) return "file_type_not_allowed";
  if (!(f.size > 0 && f.size <= MAX_BYTES)) return "file_too_large";
  return null;
}

// values: members.doc_checklist ({ items: { key: true } })
export function renderChecklist(container, idPrefix, values) {
  injectStyle();
  const on = (values && values.items) || {};
  const nodes = [];
  for (const g of CHECKLIST) {
    const head = document.createElement("p");
    head.className = "dl-group";
    head.textContent = g.group;
    nodes.push(head);
    for (const [key, label] of g.items) {
      const l = document.createElement("label");
      l.className = "dl-check";
      const box = document.createElement("input");
      box.type = "checkbox"; box.id = idPrefix + key; box.dataset.key = key; box.checked = on[key] === true;
      const t = document.createElement("span");
      t.textContent = label;
      l.append(box, t);
      nodes.push(l);
    }
  }
  container.replaceChildren(...nodes);
}

export function readChecklist(container) {
  const items = {};
  container.querySelectorAll("input[type=checkbox][data-key]").forEach((b) => { if (b.checked) items[b.dataset.key] = true; });
  return { items };
}

// Choosing files again adds to the list instead of replacing it. onReject(file, reason) is called for files that are refused.
export function filePicker(input, list, onReject) {
  injectStyle();
  let files = [];
  function draw() {
    list.replaceChildren(...files.map((f, i) => {
      const li = document.createElement("li");
      const name = document.createElement("span"); name.className = "dl-name"; name.textContent = f.name;
      const size = document.createElement("span"); size.className = "dl-size"; size.textContent = fmtSize(f.size);
      const rm = document.createElement("button");
      rm.type = "button"; rm.className = "dl-remove"; rm.textContent = "ลบ";
      rm.setAttribute("aria-label", "ลบไฟล์ " + f.name);
      rm.onclick = () => { files.splice(i, 1); draw(); input.focus(); };
      li.append(name, size, rm);
      return li;
    }));
  }
  input.addEventListener("change", () => {
    for (const f of input.files) {
      const bad = checkFile(f);
      if (bad) { onReject && onReject(f, bad); continue; }
      if (files.some((x) => x.name === f.name && x.size === f.size)) continue;   // same file picked twice
      files.push(f);
    }
    input.value = "";
    draw();
  });
  return { files: () => files.slice(), clear: () => { files = []; draw(); } };
}

// items: [{ file, kind }]. api(path, opts) must add the right Authorization header.
// Returns { done: [names], failed: [{ name, reason }] }; it carries on after a failed file.
export async function uploadAll({ sb, api, base = "/api/member/docs", items, onProgress }) {
  const done = [], failed = [];
  for (let i = 0; i < items.length; i++) {
    const { file, kind } = items[i];
    onProgress && onProgress(i + 1, items.length, file);
    const meta = { kind, filename: file.name, mime: file.type, size: file.size };
    const u = await api(base, { method: "POST", body: { op: "upload-url", ...meta } });
    if (!u.ok) { failed.push({ name: file.name, reason: u.data?.error || "server_error" }); continue; }
    const { error } = await sb.storage.from("member-docs").uploadToSignedUrl(u.data.path, u.data.token, file, { contentType: file.type });
    if (error) { failed.push({ name: file.name, reason: "upload_failed" }); continue; }
    const c = await api(base, { method: "POST", body: { op: "confirm", path: u.data.path, ...meta } });
    if (!c.ok) { failed.push({ name: file.name, reason: c.data?.error || "server_error" }); continue; }
    done.push(file.name);
  }
  return { done, failed };
}
