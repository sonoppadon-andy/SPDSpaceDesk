// Shared by the sign-up form (index), the applicant status page and the member page.
//  - CHECKLIST / renderChecklist / readChecklist: contract documents the applicant can prepare
//  - filePicker: lets the user add files several times, shows them, and remove any before upload
//  - uploadAll: uploads files one by one through /api/member/docs (or /api/applicant/docs)
// Limits match the server (lib/handlers/member-docs.js): PDF, JPG, PNG, up to 10 MB per file.

export const MIMES = ["application/pdf", "image/jpeg", "image/png"];
export const MAX_BYTES = 10 * 1024 * 1024;
// round 7: three required document groups — แบบบุคคล (id_card), แบบบริษัท (company_cert, which may be ภ.พ.20),
// and the bank account copy. house_reg / poa / pp20 / other / contract_doc are older kinds still shown when a file exists.
export const BANK_NOTE = "ชื่อบัญชีธนาคารของผู้โอนเงินต้องตรงกับชื่อผู้เช่า (บุคคลธรรมดาหรือนิติบุคคล) ที่ระบุไว้ในใบเสนอราคาฉบับนี้เท่านั้น บริษัทขอสงวนสิทธิ์ในการระงับการดำเนินการโอนคืนเงินประกัน หากตรวจพบว่าชื่อบัญชีผู้โอนไม่ตรงกับข้อมูลผู้เช่า";
export const DOC_LABEL = {
  id_card: "สำเนาบัตรประชาชนของผู้มีอำนาจลงนาม", house_reg: "สำเนาทะเบียนบ้านของผู้มีอำนาจลงนาม (แบบเดิม)",
  company_cert: "สำเนาหนังสือรับรองของบริษัทหรือ ภ.พ.20", poa: "หนังสือมอบอำนาจ (แบบเดิม)", pp20: "ภ.พ. 20 (แบบเดิม)",
  bank_copy: "สำเนาบัญชีธนาคารสำหรับโอนเงินคืนเงินประกัน", other: "เอกสารอื่น ๆ (แบบเดิม)", contract_doc: "เอกสารประกอบสัญญา (แบบเดิม)",
};
export const DOC_LABEL_EN = {
  id_card: "Signatory's ID card", house_reg: "Signatory's house registration", company_cert: "Company affidavit or VAT registration (Por Por 20)",
  poa: "Power of attorney", pp20: "VAT registration (Por Por 20)", bank_copy: "Bank account copy for the deposit refund",
  other: "Other documents", contract_doc: "Contract documents (old)",
};
// required document groups, in display order: [group title, kind]
export const REQUIRED_DOCS = [["แบบบุคคล", "id_card"], ["แบบบริษัท", "company_cert"], ["สำเนาบัญชีธนาคาร", "bank_copy"]];
export const REQUIRED_KINDS = REQUIRED_DOCS.map((d) => d[1]);
// kept for pages that still read a checklist: one item per group
export const CHECKLIST = [
  { group: "แบบบุคคล", items: [["id_card", DOC_LABEL.id_card]] },
  { group: "แบบบริษัท", items: [["company_cert", DOC_LABEL.company_cert]] },
];
const ORDER = ["id_card", "company_cert", "bank_copy", "house_reg", "poa", "pp20", "other", "contract_doc"];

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
.dl-table{width:100%;border-collapse:collapse;font-size:14px}
.dl-table td{padding:9px 8px;border-bottom:1px solid rgba(111,78,55,.15);vertical-align:top}
.dl-table td.dl-k{width:34%}
.dl-table .dl-k b{display:block;font-weight:600}.dl-table .dl-k small{display:block;color:var(--muted,#6b5a52);font-size:12px}
.dl-file{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid rgba(111,78,55,.2);border-radius:8px;background:#FBF4E6;margin-bottom:5px;font-size:13px}
.dl-file .dl-name{flex:1;min-width:0;overflow-wrap:anywhere}
.dl-file a,.dl-btn{font-size:12.5px;border:1px solid rgba(111,78,55,.5);border-radius:6px;padding:2px 9px;background:#FFFDF7;color:#6F4E37;text-decoration:none;cursor:pointer;white-space:nowrap;font:inherit}
.dl-file .dl-del{color:#A4442F;border-color:rgba(164,68,47,.5)}
.dl-miss{display:inline-block;font-size:12px;font-weight:600;color:#A4442F;border:1px solid rgba(164,68,47,.5);border-radius:999px;padding:1px 10px;background:rgba(164,68,47,.06)}
.dl-add{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.dl-add input{display:none}
.dl-vlist{list-style:none;margin:6px 0;padding:0;border:1px solid rgba(111,78,55,.18);border-radius:8px}
.dl-vlist li{display:grid;grid-template-columns:minmax(180px,34%) 1fr auto;gap:10px;align-items:center;padding:6px 10px;border-bottom:1px dashed rgba(111,78,55,.18);font-size:13.5px}
.dl-vlist li:last-child{border-bottom:0}
.dl-vlist .dl-k{color:var(--muted,#6b5a52)}
.dl-req{color:#B3261E;font-weight:700}
.dl-gbox{border:1px solid rgba(90,70,60,.18);border-radius:12px;padding:12px 14px;margin:10px 0;background:rgba(255,255,255,.45)}
.dl-gbox.miss{border-color:rgba(179,38,30,.55);background:rgba(179,38,30,.04)}
.dl-gbox .dl-gt{font-weight:600;font-size:14px;margin:0}
.dl-gbox .dl-gl{font-size:13.5px;margin:2px 0 0}
.dl-gbox .dl-gn{font-size:12px;color:var(--muted,#6b5a52);margin:4px 0 0;line-height:1.5}
.dl-gbox .dl-gw{font-size:12.5px;color:#B3261E;margin:6px 0 0}
.dl-gbox .dl-gw:empty{display:none}
.dl-pick{display:inline-flex;align-items:center;gap:6px;margin-top:8px;cursor:pointer;font-size:13px;border:1px dashed rgba(90,70,60,.5);border-radius:8px;padding:6px 12px;background:rgba(255,255,255,.6)}
.dl-pick input{position:absolute;width:1px;height:1px;opacity:0}
.dl-pick:focus-within{outline:2px solid #5A463C;outline-offset:2px}
.dl-sum{font-size:13px;color:#B3261E;background:rgba(179,38,30,.06);border:1px solid rgba(179,38,30,.35);border-radius:10px;padding:8px 12px;margin:10px 0}
.dl-sum:empty{display:none}
.dl-note{display:block;font-size:12px;color:var(--muted,#6b5a52);margin-top:3px;line-height:1.5}
@media (max-width:720px){.dl-table td{display:block;width:auto !important;border-bottom:0}.dl-table tr{display:block;border-bottom:1px solid rgba(111,78,55,.15)}
 .dl-vlist li{grid-template-columns:1fr auto}.dl-vlist .dl-k{grid-column:1/3}}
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

// Which document rows to show: the three required kinds always, then any older kind that already has files.
export function docKindsFor(checklist, docs) {
  const has = new Set((docs || []).map((d) => d.kind));
  return ORDER.filter((k) => REQUIRED_KINDS.includes(k) || has.has(k));
}
// labels of required kinds that have no file yet
export function missingRequired(docs) {
  const has = new Set((docs || []).map((d) => d.kind));
  return REQUIRED_DOCS.filter(([, k]) => !has.has(k)).map(([g, k]) => ({ group: g, kind: k, label: DOC_LABEL[k] }));
}

// Per-type document table: one row per kind, its files, open / cancel, and "+ แนบไฟล์" for that kind.
// opts: { container, checklist, docs, canEdit, onAdd(kind, files[]), onDelete(doc), onReject(file, reason) }
export function renderDocTable(opts) {
  injectStyle();
  const { container, checklist, docs = [], canEdit, onAdd, onDelete, onReject } = opts;
  const table = document.createElement("table"); table.className = "dl-table";
  const tb = document.createElement("tbody"); table.append(tb);
  for (const kind of docKindsFor(checklist, docs)) {
    const tr = document.createElement("tr");
    const k = document.createElement("td"); k.className = "dl-k";
    const req = REQUIRED_KINDS.includes(kind);
    const b = document.createElement("b"); b.textContent = DOC_LABEL[kind] || kind;
    if (req) { const st = document.createElement("span"); st.className = "dl-req"; st.textContent = "\u00a0*"; b.append(st); }
    const sm = document.createElement("small"); sm.textContent = DOC_LABEL_EN[kind] || "";
    k.append(b, sm);
    if (kind === "bank_copy") { const n = document.createElement("small"); n.className = "dl-note"; n.textContent = BANK_NOTE; k.append(n); }
    const files = document.createElement("td");
    const mine = docs.filter((d) => d.kind === kind);
    for (const d of mine) {
      const row = document.createElement("div"); row.className = "dl-file";
      const n = document.createElement("span"); n.className = "dl-name"; n.textContent = d.filename;
      row.append(n);
      if (d.url) { const a = document.createElement("a"); a.href = d.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "เปิดไฟล์"; row.append(a); }
      if (canEdit && onDelete) {
        const x = document.createElement("button"); x.type = "button"; x.className = "dl-btn dl-del"; x.textContent = "ยกเลิก";
        x.setAttribute("aria-label", "ยกเลิกไฟล์ " + d.filename); x.onclick = () => onDelete(d);
        row.append(x);
      }
      files.append(row);
    }
    if (!mine.length) {
      const m = document.createElement("span");
      const need = REQUIRED_KINDS.includes(kind);
      m.className = need ? "dl-miss" : "";
      m.textContent = need ? "ยังไม่ได้แนบ" : "—";
      files.append(m);
    }
    const act = document.createElement("td"); act.style.textAlign = "right"; act.style.whiteSpace = "nowrap";
    if (canEdit && onAdd) {
      const lab = document.createElement("label"); lab.className = "dl-btn dl-add";
      const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = MIMES.join(",");
      lab.append(document.createTextNode("+ แนบไฟล์"), inp);
      inp.onchange = () => {
        const ok = [];
        for (const f of inp.files) { const bad = checkFile(f); if (bad) { onReject && onReject(f, bad); continue; } ok.push(f); }
        inp.value = "";
        if (ok.length) onAdd(kind, ok);
      };
      act.append(lab);
    }
    tr.append(k, files, act);
    tb.append(tr);
  }
  container.replaceChildren(table);
}

// Sign-up form (round 7): three required groups, each with its own file picker and a red asterisk.
// Returns { checklist(), items() → [{ file, kind }], missing() → [labels], refresh(), reset() }.
// onChange() is called whenever files are added or removed, so the page can enable the send button.
export function checklistWithPickers(container, idPrefix, onReject, onChange) {
  injectStyle();
  let pickers = {}, boxes = {}, touched = false, ready = false;
  function group(title, kind) {
    const box = document.createElement("div"); box.className = "dl-gbox";
    const t = document.createElement("p"); t.className = "dl-gt"; t.textContent = title;
    const star = document.createElement("span"); star.className = "dl-req"; star.textContent = " *"; t.append(star);
    const l = document.createElement("p"); l.className = "dl-gl"; l.textContent = DOC_LABEL[kind];
    box.append(t, l);
    if (kind === "bank_copy") { const n = document.createElement("p"); n.className = "dl-gn"; n.textContent = "(" + BANK_NOTE + ")"; box.append(n); }
    const pick = document.createElement("label"); pick.className = "dl-pick";
    const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = MIMES.join(",");
    inp.id = idPrefix + "f_" + kind; inp.setAttribute("aria-label", "แนบไฟล์ " + DOC_LABEL[kind]);
    pick.append(document.createTextNode("+ เลือกไฟล์ (หลายไฟล์ได้)"), inp);
    const ul = document.createElement("ul"); ul.className = "dl-picked";
    const warn = document.createElement("p"); warn.className = "dl-gw"; warn.setAttribute("role", "alert");
    box.append(pick, ul, warn);
    pickers[kind] = filePicker(inp, ul, onReject);
    inp.addEventListener("change", () => { touched = true; setTimeout(update, 0); });
    ul.addEventListener("click", (e) => { if (e.target.closest(".dl-remove")) setTimeout(update, 0); });
    boxes[kind] = { box, warn };
    return box;
  }
  function update() {
    for (const [, kind] of REQUIRED_DOCS) {
      const miss = !pickers[kind].files().length;
      boxes[kind].box.classList.toggle("miss", miss && touched);
      boxes[kind].warn.textContent = miss && touched ? "ยังไม่ได้แนบไฟล์ · กรุณาแนบ" + DOC_LABEL[kind] : "";
    }
    if (ready && onChange) onChange();
  }
  function draw() {
    pickers = {}; boxes = {}; touched = false;
    container.replaceChildren(...REQUIRED_DOCS.map(([g, k]) => group(g, k)));
    update();
  }
  draw();
  ready = true;
  const api = {
    checklist() { const items = {}; for (const k of ["id_card", "company_cert"]) if (pickers[k].files().length) items[k] = true; return { items }; },
    items() {
      const out = [];
      for (const [, kind] of REQUIRED_DOCS) for (const file of pickers[kind].files()) out.push({ file, kind });
      return out;
    },
    missing() { return REQUIRED_DOCS.filter(([, k]) => !pickers[k].files().length).map(([g]) => g); },
    showMissing() { touched = true; update(); },
    reset: draw,
  };
  return api;
}
