import "server-only";
import { createClient } from "./supabase/server";

export type EnquiryFilters = { q?: string; status?: string; course?: string; from?: string; to?: string };
const STATUSES = ["new", "contacted", "interested", "enrolled", "closed"] as const;

// Shared by the enquiries table and its CSV export so both show the same rows.
export async function findEnquiries(f: EnquiryFilters, limit = 500) {
  const sb = await createClient();
  let q = sb.from("enquiries").select("*, courses(title)").order("created_at", { ascending: false }).limit(limit);
  if (f.status && (STATUSES as readonly string[]).includes(f.status)) q = q.eq("status", f.status as (typeof STATUSES)[number]);
  if (f.course && /^[0-9a-f-]{36}$/.test(f.course)) q = q.eq("course_id", f.course);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) q = q.lte("created_at", `${f.to}T23:59:59+05:30`);
  if (f.q) {
    const term = f.q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
    if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,message.ilike.%${term}%`);
  }
  const { data } = await q;
  return data ?? [];
}

// CSV with spreadsheet-formula injection guarded (cells starting with = + - @ are prefixed with ').
export function toCsv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
