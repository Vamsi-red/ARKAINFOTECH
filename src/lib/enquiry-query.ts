import "server-only";
import { createClient } from "./supabase/server";
import { isStage, WORKING_STAGES } from "./stages";

export type EnquiryFilters = { q?: string; status?: string; priority?: string; course?: string; from?: string; to?: string; owner?: string; due?: string; channel?: string; source?: string; ids?: string[] };
export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Shared by the enquiries table and its CSV export so both show the same rows.
export async function findEnquiries(f: EnquiryFilters, limit = 500, me?: string) {
  const sb = await createClient();
  let q = sb.from("enquiries").select("*, courses(title), owner:profiles!enquiries_owner_id_fkey(full_name, email)").order("created_at", { ascending: false }).limit(limit);
  if (f.ids?.length) q = q.in("id", f.ids.filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 200));
  if (f.owner === "me" && me) q = q.eq("owner_id", me);
  else if (f.owner === "none") q = q.is("owner_id", null);
  if (f.channel && /^[a-z0-9_-]{2,30}$/.test(f.channel)) q = q.eq("channel", f.channel);
  if (f.source && ["website", "syllabus", "offer", "checkout", "import", "waitlist", "register", "walk_in", "phone", "college_visit", "referral", "other"].includes(f.source)) q = q.eq("source", f.source);
  // due: follow-up date today or earlier, or brand-new leads nobody touched for 24h (closed/enrolled excluded)
  if (f.due === "1") q = q.not("status", "in", "(enrolled,closed)")
    .or(`next_follow_up.lte.${todayIST()},and(status.eq.new,created_at.lt.${new Date(Date.now() - 864e5).toISOString()})`);
  // none: being worked (past new, still open) but no follow-up date set
  if (f.due === "none") q = q.in("status", WORKING_STAGES).is("next_follow_up", null);
  if (isStage(f.status)) q = q.eq("status", f.status);
  if (f.priority && ["high", "normal", "low"].includes(f.priority)) q = q.eq("priority", f.priority);
  if (f.course && /^[0-9a-f-]{36}$/.test(f.course)) q = q.eq("course_id", f.course);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) q = q.lte("created_at", `${f.to}T23:59:59+05:30`);
  if (f.q) {
    const term = f.q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
    const no = term.match(/^L-?(\d{1,9})$/i)?.[1] ?? (/^\d{4,6}$/.test(term) ? term : null); // L-1042, or 1042 (phone numbers are longer)
    if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,college.ilike.%${term}%,message.ilike.%${term}%${no ? `,lead_no.eq.${no}` : ""}`);
  }
  const { data } = await q;
  return data ?? [];
}

// CSV with spreadsheet-formula injection guarded (cells starting with = + - @ are prefixed with ').
export function toCsv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // text that a spreadsheet would run as a formula; numbers (negative amounts) are safe
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
