// Salaries, ID documents and bank details: what's logged when someone else opens them, and masking. Pure (the checks script imports it).
export const VIEW_KINDS = {
  salary: "Salary", payslip: "Payslip", payroll: "Payroll month", payroll_export: "Payroll download",
  staff_document: "Staff document", student_document: "Student document", vendor_bank: "Vendor bank details",
} as const;
export type ViewKind = keyof typeof VIEW_KINDS;
export const FRESH_MINUTES = 60; // someone else's salary or ID data needs a sign-in within this long

// Sign in again, then come back here.
export const againUrl = (next: string) => `/login?again=1&next=${encodeURIComponent(next)}`;

// "HDFC 50100012345678, IFSC HDFC0001234" → "HDFC ••••5678, IFSC HDFC0001234"; "ravi.k@okhdfc" → "ra•••@okhdfc".
export const maskBank = (s: string) => s.replace(/([\w.-]{2})[\w.-]*@([a-z][\w.-]*)/gi, "$1•••@$2").replace(/\b\d{6,}\b/g, (d) => `••••${d.slice(-4)}`);

// A staff or student document's link: through /open (checked, recorded, one-minute link), coming back to `back` after a sign-in.
export const openUrl = (bucket: "staff-files" | "student-files", path: string, back: string) => `/open?b=${bucket}&p=${encodeURIComponent(path)}&back=${encodeURIComponent(back)}`;
