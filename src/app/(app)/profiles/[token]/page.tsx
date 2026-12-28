import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSigned } from "@/lib/signed";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";

export const metadata: Metadata = { title: "Student profiles", robots: { index: false } };

// Public on purpose: the link Placements emails a company, to see the students sent for an opening (details and resume).
// Signed, and it stops working on the date the record says (30 days). Read with the service key: only these students.
export default async function SharedProfiles({ params }: { params: Promise<{ token: string }> }) {
  const id = readSigned("profiles", decodeURIComponent((await params).token));
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const { data: share } = await db.from("profile_shares").select("student_ids, message, expires_on, created_at, openings(title, kind, location, companies(name))").eq("id", id).maybeSingle();
  if (!share) notFound();
  const o = share.openings;
  if (share.expires_on < todayIST()) return (
    <div className="mx-auto max-w-md px-4 py-16"><div className="card text-center">
      <img src="/assets/arka-logo.png" alt="Arka Infotech" className="mx-auto h-9 w-auto" />
      <h1 className="mt-5 text-xl font-bold text-navy">This link has expired</h1>
      <p className="muted mt-2 text-sm">It worked until {niceDay(share.expires_on)}. Reply to the email it came in and Arka Infotech&apos;s placement team will send a new one.</p>
    </div></div>
  );
  const ids = share.student_ids;
  const [{ data: people }, { data: extra }, { data: enrols }, { data: docs }] = await Promise.all([
    db.from("profiles").select("id, full_name, qualification, specialization, college, graduation_year, city, linkedin_url").in("id", ids),
    db.from("placement_students").select("student_id, skills").in("student_id", ids),
    db.from("enrolments").select("student_id, completed_at, courses(title)").in("student_id", ids),
    db.from("student_documents").select("student_id, file_path, created_at").eq("kind", "resume").in("student_id", ids).order("created_at", { ascending: false }),
  ]);
  const latest = ids.map((s) => docs?.find((d) => d.student_id === s)).filter((d): d is NonNullable<typeof d> => !!d);
  const signed = latest.length ? (await db.storage.from("student-files").createSignedUrls(latest.map((d) => d.file_path), 3600)).data ?? [] : [];
  const resume = (s: string) => signed.find((x) => x.path === latest.find((d) => d.student_id === s)?.file_path)?.signedUrl;
  const list = ids.map((s) => people?.find((p) => p.id === s)).filter((p): p is NonNullable<typeof p> => !!p);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-9 w-auto" />
      <h1 className="mt-5 text-2xl font-bold text-navy">{list.length} student profile{list.length === 1 ? "" : "s"} for {o?.title}{o?.companies?.name ? ` · ${o.companies.name}` : ""}</h1>
      <p className="muted mt-1 text-sm">From Arka Infotech&apos;s placement team, {niceDay(share.created_at.slice(0, 10))}. This link works until {niceDay(share.expires_on)}; resume links open for an hour after loading the page.</p>
      {share.message ? <p className="card mt-5 whitespace-pre-line text-sm">{share.message}</p> : null}
      <ul className="mt-6 space-y-4">{list.map((p) => { const url = resume(p.id), skills = extra?.find((x) => x.student_id === p.id)?.skills, mine = (enrols ?? []).filter((e) => e.student_id === p.id); return (
        <li key={p.id} className="card">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-navy">{p.full_name || "Student"}</h2>
              <p className="text-sm text-slate-600">{[[p.qualification, p.specialization].filter(Boolean).join(" in "), p.college, p.graduation_year ? `graduating ${p.graduation_year}` : null, p.city].filter(Boolean).join(" · ") || "Details not filled in yet"}</p>
            </div>
            {url ? <a className="btn" href={url} target="_blank" rel="noopener">Resume</a> : <span className="muted text-sm">No resume uploaded yet</span>}
          </div>
          {mine.length ? <p className="mt-2 text-sm"><span className="font-semibold">Trained at Arka:</span> {mine.map((e) => `${e.courses?.title ?? "Course"}${e.completed_at ? " (completed)" : " (in progress)"}`).join(", ")}</p> : null}
          {skills ? <p className="mt-1 text-sm"><span className="font-semibold">Skills:</span> {skills}</p> : null}
          {p.linkedin_url ? <p className="mt-1 text-sm"><a className="text-brand-600 underline" href={p.linkedin_url} target="_blank" rel="noopener nofollow">LinkedIn</a></p> : null}
        </li>); })}</ul>
      <p className="muted mt-8 text-center text-xs">To set up interviews, reply to the email this link came in.</p>
    </div>
  );
}
