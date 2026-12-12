import type { Metadata } from "next";
import { requireLeads } from "@/lib/auth";
import { findEnquiries } from "@/lib/enquiry-query";
import { scorecard } from "@/lib/scorecard";
import { PageTitle, Stat, paise } from "@/components/app/ui";

export const metadata: Metadata = { title: "My dashboard" };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

export default async function CounsellorHome() {
  const { profile } = await requireLeads("/counsellor");
  const [due, unassigned, [me]] = await Promise.all([
    findEnquiries({ due: "1", owner: "me" }, 20, profile.id),
    findEnquiries({ owner: "none", status: "new" }, 10, profile.id),
    scorecard(daysAgo(30), profile.id),
  ]);
  return (
    <>
      <PageTitle title={`Hi ${(profile.full_name || "there").split(" ")[0]}`} sub="Your leads and results for the last 30 days." />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Leads assigned" value={me?.leads ?? 0} hint="last 30 days" />
        <Stat label="Contacted" value={pct(me?.contacted ?? 0, me?.leads ?? 0)} hint={`${me?.contacted ?? 0} of ${me?.leads ?? 0}`} />
        <Stat label="Became students" value={me?.enrolled ?? 0} hint={`${pct(me?.enrolled ?? 0, me?.leads ?? 0)} conversion`} />
        <Stat label="Revenue from your students" value={paise(me?.revenue ?? 0)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Follow up today</h2><a className="text-sm text-brand-600 underline" href="/counsellor/enquiries?due=1&owner=me">All</a></div>
          {due.length ? <ul className="mt-2 divide-y divide-line">{due.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><div><a className="font-semibold text-navy hover:underline" href={`/counsellor/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"} · {e.phone}</p></div>
              <span className="pill shrink-0 bg-red-50 text-red-700">{e.next_follow_up ?? "waiting 24h+"}</span></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">Nothing due. Nice work 🎉</p>}</section>
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Unassigned new leads</h2><a className="text-sm text-brand-600 underline" href="/counsellor/enquiries?owner=none&view=list">All</a></div>
          {unassigned.length ? <ul className="mt-2 divide-y divide-line">{unassigned.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><div><a className="font-semibold text-navy hover:underline" href={`/counsellor/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"}</p></div>
              <a className="text-sm font-semibold text-brand-600 underline" href={`/counsellor/enquiries/${e.id}`}>Pick up</a></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">No unassigned leads waiting.</p>}</section>
      </div>
    </>
  );
}
