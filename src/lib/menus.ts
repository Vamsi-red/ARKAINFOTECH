import type { Nav } from "@/components/app/NavLinks";

// Every portal's menu, in one place. Order follows how often each role opens a page: the first block is the daily work
// (no heading), then groups by job, setup last, "Me" (their own HR page) at the very bottom. Each page lives in one portal:
// website pages in Content, job postings in HR, money in Accounts; admins reach the other portals from "Your areas".
// A plain string is a group heading (see NavLinks).
export const MENUS = {
  admin: [
    ["/admin", "Dashboard"], ["/admin/work", "My Work"], ["/admin/enquiries", "Leads"], ["/admin/payments", "Payments"], ["/admin/students", "Students"], ["/admin/batches", "Batches"],
    "Academics", ["/admin/calendar", "Calendar"], ["/admin/courses", "Courses & tracks"], ["/admin/trainers", "Trainers"], ["/admin/support", "Student support"], ["/admin/announcements", "Announcements"],
    "Sales", ["/admin/sales", "Sales team"], ["/admin/dues", "Fee dues"], ["/admin/coupons", "Coupons"], ["/admin/referrals", "Referrals"], ["/admin/broadcasts", "Broadcasts"], ["/admin/templates", "Templates"],
    "Insights", ["/admin/reports", "Reports"], ["/admin/history", "History"],
    "Setup", ["/admin/team", "Team & access"], ["/admin/org", "Org chart"], ["/admin/rules", "Rules"],
  ],
  manager: [
    // live edits, Dec 2026: courses 85, tracks 43, website content 21, batches 12, blog 6, testimonials 2, trainers 1
    ["/manager", "Dashboard"], ["/manager/work", "My Work"], ["/manager/courses", "Courses & tracks"], ["/manager/content", "Website content"], ["/manager/batches", "Batches"],
    "Website", ["/manager/blog", "Blog"], ["/manager/testimonials", "Testimonials"], ["/manager/trainers", "Trainers"], ["/manager/brochures", "Brochures"], ["/manager/media", "Media"],
    "Me", ["/manager/me", "My HR"],
  ],
  counsellor: [
    // a counsellor's day is calls; team leads check their team daily, so Team (leads only) sits in the top block
    ["/sales", "Dashboard"], ["/sales/next", "Next lead"], ["/sales/enquiries", "Leads"], ["/sales/add", "Add lead"], ["/sales/team", "Team"], ["/sales/work", "My Work"],
    "Money", ["/sales/collections", "Collections"], ["/sales/incentives", "My performance"],
    "Me", ["/sales/me", "My HR"],
  ],
  trainer: [
    ["/trainer", "My batches"], ["/trainer/work", "My Work"], ["/trainer/reports", "Reports"],
    "Me", ["/trainer/me", "My HR"],
  ],
  hr: [
    // daily: who is in, leave and requests to decide, and hiring (sales roles turn over fast); monthly: payroll; job postings, exits, assets and holidays open from their parent page
    ["/hr", "Dashboard"], ["/hr/work", "My Work"], ["/hr/attendance", "Attendance"], ["/hr/leave", "Leave"], ["/hr/requests", "Requests"], ["/hr/hiring", "Hiring"],
    "People", ["/hr/employees", "Employees"], ["/hr/reviews", "Reviews"],
    "Pay", ["/hr/payroll", "Payroll"], ["/hr/reports", "Reports"],
    "Me", ["/hr/me", "My HR"],
  ],
  accounts: [
    // live money edits, Dec 2026: payments 65, invoices 6, instalments 6; daily: confirm payments, chase dues, refunds, claims and bills; monthly: payouts, reconcile, tax
    ["/accounts", "Dashboard"], ["/accounts/work", "My Work"], ["/accounts/payments", "Payments"], ["/accounts/dues", "Dues"], ["/accounts/refunds", "Refunds"], ["/accounts/expenses", "Expenses"],
    "Payouts", ["/accounts/trainers", "Trainer pay"], ["/accounts/incentives", "Incentives"],
    "Records", ["/accounts/invoices", "Invoices"], ["/accounts/reconcile", "Reconcile"], ["/accounts/tax", "Tax records"],
    "Me", ["/accounts/me", "My HR"],
  ],
  placement: [
    // daily: applicants and interviews (inside Openings), students, company calls, mock interviews; monthly: results
    ["/placement-cell", "Dashboard"], ["/placement-cell/work", "My Work"], ["/placement-cell/openings", "Openings"], ["/placement-cell/students", "Students"], ["/placement-cell/companies", "Companies"], ["/placement-cell/prep", "Career prep"],
    "Results", ["/placement-cell/placed", "Placed students"], ["/placement-cell/reports", "Reports"],
    "Me", ["/placement-cell/me", "My HR"],
  ],
  operations: [
    // daily: the team's day (dashboard, then My Work → Team), the issue desk and purchase approvals; monthly: departments, renewals, reports.
    // Documents is a My Work tab like everyone's, so it has no menu link of its own
    ["/operations", "Dashboard"], ["/operations/work", "My Work"], ["/operations/issues", "Issues"], ["/operations/purchases", "Purchases"],
    "Records", ["/operations/fees", "Student fees"], ["/operations/departments", "Departments"], ["/operations/renewals", "Renewals"], ["/operations/reports", "Reports"],
    "Me", ["/operations/me", "My HR"],
  ],
} satisfies Record<string, Nav>;
export type Area = keyof typeof MENUS;

// Students: the daily block is learning (courses, live classes, what's due, messages), then practice, career and account.
// Students: what they do every day first (class, lessons, work due), then weekly learning, career near the end of a course, account last.
export const STUDENT_MENU: Nav = [
  ["/portal", "Dashboard"], ["/portal/courses", "My courses"], ["/portal/classes", "Live classes"], ["/portal/assignments", "Assignments"], ["/portal/quizzes", "Quizzes"], ["/portal/messages", "Messages"],
  "Learning", ["/portal/practice", "Coding practice"], ["/portal/projects", "Projects"], ["/portal/progress", "My progress"], ["/portal/ai-mentor", "AI mentor"], ["/portal/community", "Community"],
  "Career", ["/portal/career", "Jobs"], ["/portal/resume", "Resume builder"], ["/portal/mock-interview", "Mock interview"], ["/portal/portfolio", "Portfolio builder"],
  "Account", ["/portal/payments", "Payments"], ["/portal/profile", "Settings"], ["/portal/support", "Help & support"],
];
// Pages kept out of the menu, opened from the page they belong to (which the menu then marks).
export const INSIDE: Record<string, string> = {
  "/portal/plan": "/portal/progress", "/portal/leaderboard": "/portal/progress", "/portal/console-lab": "/portal/practice",
  "/portal/ats-checker": "/portal/resume", "/portal/browse": "/portal/courses",
  "/manager/calendar": "/manager/batches", "/sales/org": "/sales/team",
  "/accounts/purchases": "/accounts/expenses", "/accounts/vendors": "/accounts/expenses",
  "/hr/jobs": "/hr/hiring", "/hr/exits": "/hr/employees", "/hr/assets": "/hr/employees", "/hr/holidays": "/hr/leave",
};
export const insideOf = (path: string) => Object.entries(INSIDE).find(([k]) => path === k || path.startsWith(k + "/"))?.[1] ?? path;

const BASE = Object.fromEntries(Object.entries(MENUS).map(([a, nav]) => [a, (nav[0] as [string, string])[0]])) as Record<Area, string>;
const LEAD_ONLY = new Set(["/sales/team"]);
// Pages everyone in a portal keeps, whatever an admin narrows: its home, My Work, My HR and search.
const isOpen = (path: string, base: string) => [base, `${base}/work`, `${base}/me`, `${base}/search`].some((o) => path === o || (o !== base && path.startsWith(o + "/")));
const pathOf = (href: string) => href.split("?")[0];

// Section access (Admin → Team → a person → What they see): the menu pages a person may open, stored as their hrefs in the
// sign-in record (app_metadata.sections), so every request can check them without a database call. A portal with none of
// its pages listed stays fully open; the portal itself still needs the role (the layouts and the database check that).
export function canOpen(page: string, sections: unknown) {
  if (!Array.isArray(sections) || !sections.length) return true;
  const path = insideOf(page); // a page opened from inside another goes with that page
  const base = Object.values(BASE).find((b) => path === b || path.startsWith(b + "/"));
  if (!base || isOpen(path, base)) return true;
  const mine = sections.filter((s): s is string => typeof s === "string" && s.startsWith(base + "/"));
  return !mine.length || mine.some((s) => path === s || path.startsWith(s + "/"));
}

// A portal's menu for this person: My HR only for team members (admins work from /hr), the sales team pages only for
// leaders, and only the sections an admin left them. Headings with nothing under them go.
export function menuFor(area: Area, o: { sections?: unknown; me: boolean; lead?: boolean }): Nav {
  const keep = (MENUS[area] as Nav).filter((x) => typeof x === "string" || ((o.me || !x[0].endsWith("/me")) && (o.lead || !LEAD_ONLY.has(x[0])) && canOpen(pathOf(x[0]), o.sections)));
  return keep.filter((x, i) => typeof x !== "string" || (i + 1 < keep.length && typeof keep[i + 1] !== "string"));
}

// The pages an admin can narrow a person to, per area and menu group: everything in the menu except the pages everyone keeps.
export const sectionChoices = (area: Area) => {
  const out: { group: string; items: [string, string][] }[] = [{ group: "Overview", items: [] }];
  for (const x of MENUS[area] as Nav) {
    if (typeof x === "string") out.push({ group: x, items: [] });
    else if (!isOpen(pathOf(x[0]), BASE[area])) out.at(-1)!.items.push(x);
  }
  return out.filter((g) => g.items.length);
};
