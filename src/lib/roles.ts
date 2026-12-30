// More than one role: each person has one main role (where they land) and admins can add extra areas.
// Sales and admin are main roles only. Extras count only while the main role is a team role (the database agrees: is_hr() etc.).
export const EXTRA_ROLES = {
  manager: { name: "Content", can: "Courses, tracks, batch calendar, blog, media, brochures, testimonials, job postings and website text (publishing needs an admin)" },
  trainer: { name: "Trainer", can: "Only the batches they're picked for: classes, attendance, materials, assignments, tests and students' questions" },
  hr: { name: "HR", can: "Employees, attendance, leave, payroll and payslips, hiring, reviews, requests and exits" },
  accounts: { name: "Accounts", can: "Payments and dues, refunds, expenses and claims, invoices, vendors, trainer pay, incentives and tax records" },
  placement: { name: "Placements", can: "Companies, openings, students' applications and interviews, placed students and placement reports" },
  operations: { name: "Operations", can: "Departments, purchase requests, the issue desk, company documents and the whole team's day" },
} as const;
export type ExtraRole = keyof typeof EXTRA_ROLES;
export const isExtraRole = (r: string): r is ExtraRole => r in EXTRA_ROLES;

type P = { role: string; extra_roles?: string[] | null };
// Has this person got this role, as their main role or an extra area? (Admins pass their own checks separately.)
export const has = (p: P | null | undefined, r: string) => !!p && (p.role === r || (p.role !== "student" && !!p.extra_roles?.includes(r)));
// PostgREST filter for "people with this role or admins", to send alerts to: filter the rows with has() after.
export const roleOrAdmin = (r: ExtraRole) => `role.in.(${r},admin),extra_roles.cs.{${r}}`;
// Every area a person can open, main role first. Admins open every department portal (not Sales or Trainer, which are
// for the people doing that work: admins see leads and batches in their own portal).
export const areasOf = (p: P) => (p.role === "student" ? [] : p.role === "admin" ? ["admin", "manager", "placement", "accounts", "hr", "operations"]
  : [p.role, ...(p.extra_roles ?? []).filter((r) => r !== p.role && isExtraRole(r))]);
