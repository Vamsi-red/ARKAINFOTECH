// Split a fee into instalments: equal parts (whole rupees), remainder on the last; one per month from the first date.
export function splitPlan(totalPaise: number, parts: number, firstDue: string, everyMonths = 1) {
  const n = Math.max(1, Math.min(12, Math.floor(parts)));
  const base = Math.floor(totalPaise / n / 100) * 100;
  const [y, m, d] = firstDue.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const mm = m - 1 + i * everyMonths;
    const last = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate(); // clamp 31st → 30th/28th
    const due = new Date(Date.UTC(y, mm, Math.min(d, last))).toISOString().slice(0, 10);
    return { amount: i === n - 1 ? totalPaise - base * (n - 1) : base, due_on: due };
  });
}
