// Admin → Rules (pure; also used by the check script): the daily automatic rules (on/off and their number) and approval limits. Stored in admin_settings
// ('automation' and 'approvals'); anything missing falls back to the defaults below, so nothing changes until an admin saves.
type Num = { label: string; d: number; min: number; max: number };
export const AUTOMATION: Record<string, { label: string; who: string; n?: Num }> = {
  lead_digest: { label: "Leads to follow up today", who: "Morning email to the admin inbox with leads due or not yet contacted" },
  sales_digest: { label: "Salesperson's morning summary", who: "Email to each salesperson: leads to call today and the month against target" },
  batch_start: { label: "Batch starting soon", who: "Email to the batch's students", n: { label: "days before", d: 2, min: 1, max: 14 } },
  class_today: { label: "Class today", who: "Morning email to the batch's students and trainer (each can turn it off in their settings)" },
  absent_students: { label: "Student missing classes", who: "Bell and email to the batch's trainer", n: { label: "classes in a row", d: 3, min: 2, max: 10 } },
  enrolment: { label: "New enrolment", who: "Bell to the Academics department head (the admins if there's no head)" },
  fee_before: { label: "Fee due soon", who: "Email to the student", n: { label: "days before", d: 2, min: 1, max: 14 } },
  access_end: { label: "Course access ending", who: "Bell and email to the student before their access ends, and the day after it ends", n: { label: "days before", d: 7, min: 1, max: 30 } },
  checkout: { label: "Unfinished checkout", who: "The next morning, a bell and email to the student with a link back to checkout (once per course), and their lead moves to Payment pending with a bell to its salesperson" },
  fee_overdue: { label: "Fee overdue", who: "Email to the student 1 and 7 days after the due date, and the overdue total to the admin inbox" },
  your_day: { label: "Your day", who: "Bell to everyone with tasks due or meetings; an email too when a task is overdue or there's a meeting" },
  absent: { label: "Didn't check in", who: "Bell to their manager the next morning (only people who use check-in)" },
  reviews: { label: "Performance review due", who: "Bell and email to whoever's turn it is: the person for their self-assessment, then their manager (HR if they have none)", n: { label: "days before", d: 3, min: 1, max: 14 } },
  renewals: { label: "Renewal due", who: "Bell and email to whoever looks after it (Operations if no one does), before it's due and on the day", n: { label: "days before", d: 14, min: 1, max: 60 } },
  probation: { label: "Probation ending", who: "Bell and email to HR (the admins if there's no one in HR)", n: { label: "days before", d: 7, min: 1, max: 30 } },
};
export type RuleKey = keyof typeof AUTOMATION;
export type Rules = Record<string, { on: boolean; n: number }>;

export const LIMITS = {
  purchase: { label: "Purchase requests Operations can approve", who: "Above this estimate, an admin approves" },
  expense: { label: "Expense claims Accounts can approve", who: "Above this amount, an admin approves" },
  refund: { label: "Refunds Accounts can pay", who: "Above this amount, an admin marks it paid" },
} as const;
export type LimitKey = keyof typeof LIMITS;
export type Limits = Record<LimitKey, number>; // paise; 0 = no limit

export function readRules(v: Record<string, unknown>): Rules {
  return Object.fromEntries(Object.entries(AUTOMATION).map(([k, r]) => {
    const x = (v[k] ?? {}) as { on?: unknown; n?: unknown }, n = Number(x.n);
    return [k, { on: x.on !== false, n: r.n ? (Number.isInteger(n) && n >= r.n.min && n <= r.n.max ? n : r.n.d) : 0 }];
  }));
}

export function readLimits(v: Record<string, unknown>): Limits {
  const n = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 1e11 ? x : 0);
  return { purchase: n(v.purchase), expense: n(v.expense), refund: n(v.refund) };
}
// Over the limit and not an admin: who has to decide instead.
export const overLimit = (limits: Limits, key: LimitKey, amount: number, isAdmin: boolean) => !isAdmin && limits[key] > 0 && amount > limits[key];
