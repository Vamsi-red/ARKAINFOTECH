// Employee details shared by the admin screens and the org chart.
export const EMPLOYMENT_TYPES = { full_time: "Full-time", part_time: "Part-time", intern: "Intern", contract: "Contract" } as const;
export const EMPLOYMENT_STATUS = { probation: "On probation", active: "Active", notice: "Serving notice" } as const;
export const ROLE_LABEL: Record<string, string> = { admin: "Admin", manager: "Content manager", counsellor: "Sales", trainer: "Trainer", hr: "HR", accounts: "Accounts", placement: "Placements", operations: "Operations" };

// Staff documents (private): what each one is. HR adds the letters; employees add the rest.
export const STAFF_DOC_KINDS = {
  resume: "Resume", id_proof: "ID proof (Aadhaar, PAN…)", certificate: "Certificate", photo: "Photo",
  offer_letter: "Offer letter", appointment_letter: "Appointment letter", experience_letter: "Experience letter", other: "Other",
} as const;
export type StaffDocKind = keyof typeof STAFF_DOC_KINDS;
export const HR_ONLY_DOCS: StaffDocKind[] = ["offer_letter", "appointment_letter", "experience_letter"];

// Days until someone's next birthday (0 = today), from their date of birth and today (both YYYY-MM-DD). 29 Feb falls on 1 Mar in other years.
export function daysToBirthday(dob: string, today: string) {
  const [y, m, d] = today.split("-").map(Number), [, bm, bd] = dob.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  let next = Date.UTC(y, bm - 1, bd);
  if (next < t) next = Date.UTC(y + 1, bm - 1, bd);
  return Math.round((next - t) / 864e5);
}

// Personal details an employee (My HR) or HR (their page) can change, checked: an error to show, or the columns to save.
type Personal = Record<"phone" | "date_of_birth" | "city" | "address" | "emergency_name" | "emergency_relation" | "emergency_phone", string | null>;
export function personalDetails(f: FormData): { error: string; row?: undefined } | { error?: undefined; row: Personal } {
  const g = (k: string, max = 80) => String(f.get(k) ?? "").trim().slice(0, max);
  const dob = g("date_of_birth", 10), phone = g("phone", 20), ePhone = g("emergency_phone", 20);
  if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob < "1940-01-01" || dob > `${new Date().getFullYear() - 14}-12-31`)) return { error: "Pick a real date of birth." };
  if ([phone, ePhone].some((p) => p && !/^\+?[0-9][0-9\s()-]{5,19}$/.test(p))) return { error: "Phone numbers: digits, with spaces, + or - if you like." };
  return { row: { phone: phone || null, date_of_birth: dob || null, city: g("city") || null, address: g("address", 300) || null,
    emergency_name: g("emergency_name") || null, emergency_relation: g("emergency_relation", 40) || null, emergency_phone: ePhone || null } };
}
