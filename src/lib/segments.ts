import "server-only";
import { createAdminClient } from "./supabase/admin";
import { todayIST } from "./enquiry-query";

export type Segment = { who: "leads" | "students" | "dues"; stage?: string; course?: string; batch?: string; channel?: string };
export type Person = { name: string; email: string | null; phone: string | null; leadId?: string };
const isId = (v?: string) => !!v && /^[0-9a-f-]{36}$/.test(v);

// Who a broadcast goes to. Leads: by stage ("open", a stage, or "later" = closed because of timing), course, source.
export async function segmentPeople(s: Segment): Promise<Person[]> {
  const db = createAdminClient();
  let out: Person[] = [];
  if (s.who === "leads") {
    let q = db.from("enquiries").select("id, name, email, phone, status, lost_reason").limit(5000);
    if (s.stage === "open" || !s.stage) q = q.in("status", ["new", "contacted", "interested"]);
    else if (s.stage === "later") q = q.eq("status", "closed").in("lost_reason", ["timing", "no_response"]);
    else if (["new", "contacted", "interested", "enrolled", "closed"].includes(s.stage)) q = q.eq("status", s.stage as "new");
    if (isId(s.course)) q = q.eq("course_id", s.course!);
    if (s.channel && /^[a-z0-9_-]{2,30}$/.test(s.channel)) q = q.eq("channel", s.channel);
    out = ((await q).data ?? []).map((l) => ({ name: l.name, email: l.email, phone: l.phone, leadId: l.id }));
  } else if (s.who === "students") {
    let q = db.from("enrolments").select("profiles(full_name, email, phone)").eq("status", "active").limit(5000);
    if (isId(s.course)) q = q.eq("course_id", s.course!);
    if (isId(s.batch)) q = q.eq("batch_id", s.batch!);
    out = ((await q).data ?? []).map((e) => ({ name: e.profiles?.full_name ?? "", email: e.profiles?.email ?? null, phone: e.profiles?.phone ?? null }));
  } else {
    const { data } = await db.from("instalments").select("profiles!instalments_student_id_fkey(full_name, email, phone)").is("payment_id", null).lte("due_on", new Date(Date.parse(todayIST()) + 7 * 864e5).toISOString().slice(0, 10));
    out = (data ?? []).map((d) => ({ name: d.profiles?.full_name ?? "", email: d.profiles?.email ?? null, phone: d.profiles?.phone ?? null }));
  }
  // one per email (or phone for leads without email), minus unsubscribes
  const { data: opt } = await db.from("email_optouts").select("email");
  const blocked = new Set((opt ?? []).map((o) => o.email));
  const seen = new Set<string>();
  return out.filter((p) => {
    const key = (p.email ?? "").toLowerCase() || p.phone || "";
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return !p.email || !blocked.has(p.email.toLowerCase());
  });
}
