"use server";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { segmentPeople, type Segment } from "@/lib/segments";
import { emailConfigured, sendEmail, siteUrl } from "@/lib/email";
import { signId } from "@/lib/signed";
import { firstName } from "@/lib/templates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const MAX = 90; // Resend's free plan sends 100 emails a day
const seg = (f: FormData): Segment => ({ who: (["leads", "students", "dues"].includes(str(f, "who")) ? str(f, "who") : "leads") as Segment["who"], stage: str(f, "stage"), course: str(f, "course"), batch: str(f, "batch"), channel: str(f, "channel") });
const qs = (s: Segment) => new URLSearchParams(Object.entries(s).filter(([, v]) => v) as [string, string][]).toString();

export async function sendBroadcast(form: FormData) {
  const { profile } = await requireAdminWrite();
  const s = seg(form), back = (k: string, m: string): never => redirect(`/admin/broadcasts?${qs(s)}&${k}=${encodeURIComponent(m)}`);
  const subject = str(form, "subject").slice(0, 160), body = str(form, "body").slice(0, 5000);
  if (!subject || !body) back("error", "Write a subject and a message.");
  if (!emailConfigured()) back("error", "Email isn't set up yet (Resend), so nothing can be sent.");
  const people = (await segmentPeople(s)).filter((p) => p.email);
  if (!people.length) back("error", "Nobody in this group has an email address.");
  if (people.length > MAX) back("error", `That's ${people.length} people, but the free email plan sends ${MAX} a day. Narrow the group (course, batch, source) or upgrade Resend.`);
  let sent = 0;
  for (const p of people) {
    const ok = await sendEmail(p.email!, subject, [`Hi ${firstName(p.name) || "there"},`, ...body.split(/\n{2,}/).map((x) => x.replace(/\n/g, " ")),
      `Don't want these updates? Unsubscribe: ${siteUrl()}/unsubscribe/${encodeURIComponent(signId("unsub", p.email!.toLowerCase()))}`]);
    if (ok) sent++;
  }
  await (await createClient()).from("broadcasts").insert({ subject, body, segment: s, recipients: sent, sent_by: profile.id });
  back("ok", `Sent to ${sent} of ${people.length} people.`);
}

export async function broadcastWhatsApp(form: FormData) {
  await requireAdminWrite();
  const s = seg(form);
  const ids = (await segmentPeople(s)).map((p) => p.leadId).filter(Boolean).slice(0, 200);
  if (!ids.length) redirect(`/admin/broadcasts?${qs(s)}&error=${encodeURIComponent("WhatsApp one by one works for lead groups.")}`);
  redirect(`/admin/enquiries/whatsapp?ids=${ids.join(",")}`);
}
