// Shared by the sign-up form (index), the applicant status page and the member page.
//  - CHECKLIST / renderChecklist / readChecklist: contract documents the applicant can prepare
//  - filePicker: lets the user add files several times, shows them, and remove any before upload
//  - uploadAll: uploads files one by one through /api/member/docs (or /api/applicant/docs)
// Limits match the server (lib/handlers/member-docs.js): PDF, JPG, PNG, up to 10 MB per file.

export const MIMES = ["application/pdf", "image/jpeg", "image/png"];
export const MAX_BYTES = 10 * 1024 * 1024;
// one document kind per checklist item (same keys), plus the bank copy, "other" and the old catch-all kind
export const DOC_LABEL = {
  id_card: "สำเนาบัตรประชาชนของผู้มีอำนาจลงนาม", house_reg: "สำเนาทะเบียนบ้านของผู้มีอำนาจลงนาม",
  company_cert: "สำเนาหนังสือรับรองของบริษัท", poa: "หนังสือมอบอำนาจ", pp20: "ภ.พ. 20",
  bank_copy: "สำเนาบัญชีธนาคาร (ถ้ามี)", other: "เอกสารอื่น ๆ", contract_doc: "เอกสารประกอบสัญญา (แบบเดิม)",
};
export const DOC_LABEL_EN = {
  id_card: "Signatory's ID card", house_reg: "Signatory's house registration", company_cert: "Company affidavit",
  poa: "Power of attorney", pp20: "VAT registration (Por Por 20)", bank_copy: "Bank account copy (if available)",
  other: "Other documents", contract_doc: "Contract documents (old)",
};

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

// Which document rows to show: every ticked checklist item, the bank copy, "other",
// and any other kind that already has files (for example the old contract_doc).
export function docKindsFor(checklist, docs) {
  const ticked = (checklist && checklist.items) || {};
  const order = ["id_card", "house_reg", "company_cert", "poa", "pp20", "bank_copy", "other", "contract_doc"];
  const has = new Set((docs || []).map((d) => d.kind));
  return order.filter((k) => ticked[k] || k === "bank_copy" || k === "other" || has.has(k));
}

// Per-type document table: one row per kind, its files, open / cancel, and "+ แนบไฟล์" for that kind.
// opts: { container, checklist, docs, canEdit, onAdd(kind, files[]), onDelete(doc), onReject(file, reason) }
export function renderDocTable(opts) {
  injectStyle();
  const { container, checklist, docs = [], canEdit, onAdd, onDelete, onReject } = opts;
  const ticked = (checklist && checklist.items) || {};
  const table = document.createElement("table"); table.className = "dl-table";
  const tb = document.createElement("tbody"); table.append(tb);
  for (const kind of docKindsFor(checklist, docs)) {
    const tr = document.createElement("tr");
    const k = document.createElement("td"); k.className = "dl-k";
    const b = document.createElement("b"); b.textContent = (ticked[kind] ? "✓ " : "") + (DOC_LABEL[kind] || kind);
    const sm = document.createElement("small"); sm.textContent = DOC_LABEL_EN[kind] || "";
    k.append(b, sm);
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
      m.className = ticked[kind] ? "dl-miss" : "";
      m.textContent = ticked[kind] ? "ยังไม่ได้แนบ" : "—";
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

// Sign-up form: the checklist with a file picker under each ticked item, plus the bank copy (if available)
// and "other". Returns { checklist(), items() → [{ file, kind }], reset() }.
export function checklistWithPickers(container, idPrefix, onReject) {
  injectStyle();
  let pickers = {};
  function slot(kind, labelText) {
    const box = document.createElement("div"); box.className = "dl-drop"; box.style.margin = "4px 0 10px 26px";
    const lab = document.createElement("label"); lab.style.marginTop = "0"; lab.textContent = labelText;
    const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = MIMES.join(",");
    inp.id = idPrefix + "f_" + kind; lab.htmlFor = inp.id;
    const ul = document.createElement("ul"); ul.className = "dl-picked";
    box.append(lab, inp, ul);
    pickers[kind] = filePicker(inp, ul, onReject);
    return box;
  }
  function draw() {
    pickers = {};
    const nodes = [];
    for (const g of CHECKLIST) {
      const head = document.createElement("p"); head.className = "dl-group"; head.textContent = g.group; nodes.push(head);
      for (const [key, label] of g.items) {
        const l = document.createElement("label"); l.className = "dl-check";
        const box = document.createElement("input"); box.type = "checkbox"; box.id = idPrefix + key; box.dataset.key = key;
        const t = document.createElement("span"); t.textContent = label; l.append(box, t);
        const s = slot(key, "แนบไฟล์ " + label + " (เลือกได้หลายไฟล์)"); s.hidden = true;
        box.onchange = () => { s.hidden = !box.checked; };
        nodes.push(l, s);
      }
    }
    const bankHead = document.createElement("p"); bankHead.className = "dl-group"; bankHead.textContent = "สำเนาบัญชีธนาคาร"; nodes.push(bankHead);
    const bl = document.createElement("label"); bl.className = "dl-check";
    const bb = document.createElement("input"); bb.type = "checkbox"; bb.id = idPrefix + "bank";
    const bt = document.createElement("span"); bt.textContent = "สำเนาบัญชีธนาคารสำหรับโอนเงินคืนประกัน (ถ้ามี)"; bl.append(bb, bt);
    const bs = slot("bank_copy", "แนบไฟล์สำเนาบัญชีธนาคาร"); bs.hidden = true; bb.onchange = () => { bs.hidden = !bb.checked; };
    const oh = document.createElement("p"); oh.className = "dl-group"; oh.textContent = "เอกสารอื่น ๆ (ถ้ามี)";
    const os = slot("other", "แนบไฟล์อื่น ๆ"); os.style.marginLeft = "0";
    nodes.push(bl, bs, oh, os);
    container.replaceChildren(...nodes);
  }
  draw();
  return {
    checklist() { return readChecklist(container); },
    items() {
      const out = [];
      container.querySelectorAll("input[type=checkbox][data-key]").forEach((b) => {
        if (b.checked) for (const file of pickers[b.dataset.key].files()) out.push({ file, kind: b.dataset.key });
      });
      if (container.querySelector("#" + idPrefix + "bank").checked) for (const file of pickers.bank_copy.files()) out.push({ file, kind: "bank_copy" });
      for (const file of pickers.other.files()) out.push({ file, kind: "other" });
      return out;
    },
    reset: draw,
  };
}
