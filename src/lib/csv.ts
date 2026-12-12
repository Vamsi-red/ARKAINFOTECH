// Small RFC 4180 CSV reader (quotes, "" escapes, commas/newlines inside quotes, CRLF, BOM). Pure.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// Header aliases from Google Forms / Excel sheets → our fields.
const ALIASES: Record<string, string[]> = {
  name: ["name", "full name", "student name", "your name", "candidate name"],
  phone: ["phone", "mobile", "whatsapp", "phone number", "mobile number", "contact", "contact number", "whatsapp number"],
  email: ["email", "e-mail", "email address", "mail", "email id"],
  college: ["college", "college name", "institution", "university", "school"],
  course: ["course", "interested course", "course interested", "interested in", "program", "programme"],
  message: ["message", "notes", "note", "comments", "remarks", "query"],
};
export function mapHeaders(header: string[]) {
  const norm = header.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/\s+/g, " "));
  return Object.fromEntries(Object.entries(ALIASES).map(([k, al]) => [k, norm.findIndex((h) => al.includes(h) || al.some((a) => h.startsWith(a + " ")))])) as Record<keyof typeof ALIASES, number>;
}
