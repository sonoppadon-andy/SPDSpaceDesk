// Signs the user out after a period with no activity, and warns one minute before.
// Used on the landing, member and staff pages. Only starts when a session exists.
const IDLE_MS = 30 * 60 * 1000;
const WARN_MS = 60 * 1000;
const EVENTS = ["mousemove", "keydown", "click", "scroll", "touchstart"];

let started = false;

export function startIdleExit(sb, { redirect = "/" } = {}) {
  if (started) return;
  started = true;

  let warnTimer = null, exitTimer = null, banner = null, lastMark = 0;

  async function exit() {
    await sb.auth.signOut();
    location.replace(redirect);
  }

  function hideWarning() {
    if (banner) { banner.remove(); banner = null; }
  }

  function showWarning() {
    if (banner) return;
    banner = document.createElement("div");
    banner.setAttribute("role", "alertdialog");
    banner.setAttribute("aria-live", "assertive");
    banner.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#202B49;color:#FFFFFF;padding:14px 18px;border-radius:8px;z-index:9999;font:14px system-ui,sans-serif;display:flex;gap:14px;align-items:center;box-shadow:0 4px 18px rgba(0,0,0,.2);max-width:92vw";
    const text = document.createElement("span");
    text.textContent = "ไม่มีการใช้งาน ระบบจะออกจากระบบในอีก 1 นาที";
    const keep = document.createElement("button");
    keep.type = "button";
    keep.textContent = "ดำเนินการต่อ";
    keep.style.cssText = "background:#C5A153;color:#202B49;border:0;padding:8px 12px;border-radius:6px;font-weight:600;cursor:pointer;font:inherit";
    keep.onclick = () => { hideWarning(); reset(); };
    banner.append(text, keep);
    document.body.append(banner);
  }

  function reset() {
    clearTimeout(warnTimer);
    clearTimeout(exitTimer);
    hideWarning();
    warnTimer = setTimeout(showWarning, IDLE_MS - WARN_MS);
    exitTimer = setTimeout(exit, IDLE_MS);
  }

  function onActivity() {
    // while the warning is showing, only its button keeps the session
    if (banner) return;
    const now = Date.now();
    if (now - lastMark < 5000) return; // avoid resetting timers on every mouse move
    lastMark = now;
    reset();
  }

  sb.auth.getSession().then(({ data }) => {
    if (!data.session) { started = false; return; }
    EVENTS.forEach((e) => addEventListener(e, onActivity, { passive: true }));
    reset();
  });
}
