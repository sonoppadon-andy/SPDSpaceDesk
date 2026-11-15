// Pricing rules from the workflow document (weekdays only, Mon–Fri).
// <= 5 weekdays → daily rate; > 5 weekdays → weekly rate (per started week).
// Matches the demo's billingPlan / computeTotals / invoiceExtras.
export const VAT_RATE = 0.07;
export const WHT_RATE = 0.03;

const round2 = (n) => Math.round(n * 100) / 100;

// Counts Mon–Fri days between two YYYY-MM-DD dates, inclusive. Returns -1 if the range is invalid.
export function countWeekdays(startStr, endStr) {
  const start = new Date(startStr + "T00:00:00Z");
  const end = new Date(endStr + "T00:00:00Z");
  if (isNaN(start) || isNaN(end) || end < start) return -1;
  let n = 0;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

export function billingPlan(weekdays) {
  if (weekdays <= 0) return null;
  if (weekdays <= 5) return { mode: "day", qty: weekdays };
  return { mode: "week", qty: Math.ceil(weekdays / 5) };
}

// rates: { dayRate, dayDep, weekRate, weekDep }
export function computeTotals(plan, rates) {
  if (plan.mode === "day") {
    return { areaFee: round2(rates.dayRate * plan.qty), deposit: round2(rates.dayDep * plan.qty) };
  }
  return { areaFee: round2(rates.weekRate * plan.qty), deposit: round2(rates.weekDep * plan.qty) };
}

export function invoiceExtras(areaFee) {
  const vat = round2(areaFee * VAT_RATE);
  const wht = round2(areaFee * WHT_RATE);
  return { vat, wht, net: round2(areaFee + vat - wht) };
}
