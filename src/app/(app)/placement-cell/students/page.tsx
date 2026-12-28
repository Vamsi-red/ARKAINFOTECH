import type { Metadata } from "next";
import Link from "next/link";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { studentPool } from "@/lib/placement-pool";
import { STANDING, type Standing } from "@/lib/placements";
import { PageTitle, Status } from "@/components/app/ui";

export const metadata: Metadata = { title: "Students" };
const LOOKING: Standing[] = ["eligible", "applied", "interviewing", "offered"];

// Students who can be placed (anyone enrolled, or marked eligible), with where they stand, their courses, qualification and skills.
export default async function Students({ searchParams }: { searchParams: Promise<{ s?: string; c?: string; q?: string }> }) {
  await requirePlacement();
  const sp = await searchParams, q = (sp.q ?? "").trim().toLowerCase();
  const [pool, { data: courses }] = await Promise.all([studentPool(), (await createClient()).from("courses").select("id, title").order("sort_order")]);
  const s = sp.s && (sp.s === "looking" || sp.s in STANDING) ? sp.s : "looking";
  const course = (id: string) => courses?.find((c) => c.id === id)?.title;
  const list = pool.filter((x) => (s === "all" ? true : s === "looking" ? LOOKING.includes(x.standing) : x.standing === s))
    .filter((x) => !sp.c || x.courses.includes(sp.c))
    .filter((x) => !q || [x.full_name, x.email, x.phone, x.college, x.skills, x.qualification].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => (a.full_name ?? "").localeCompare(b.full_name ?? ""));
  const tabs: [string, string, number][] = [["looking", "Eligible, not placed", pool.filter((x) => LOOKING.includes(x.standing)).length],
    ...(Object.keys(STANDING) as Standing[]).map((k): [string, string, number] => [k, STANDING[k][0], pool.filter((x) => x.standing === k).length])];
  const qs = (k: string) => `/placement-cell/students?s=${k}${sp.c ? `&c=${sp.c}` : ""}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`;
  return (
    <>
      <PageTitle title="Students" sub="Everyone enrolled with us. Students become eligible for placements when they complete a course; mark someone eligible early (or not eligible) on their page." />
      <nav className="mb-3 flex flex-wrap gap-1 border-b border-line" aria-label="Standing">{tabs.map(([k, l, n]) => (
        <a key={k} href={qs(k)} aria-current={s === k ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${s === k ? "border-brand text-brand-600" : "border-transparent text-slate-500 hover:text-navy"}`}>{l} <span className="font-normal">{n}</span></a>))}</nav>
      <form className="mb-3 flex flex-wrap gap-2"><input type="hidden" name="s" value={s} />
        <input className="input max-w-xs" name="q" defaultValue={sp.q} placeholder="Name, college, skill, phone" aria-label="Search students" />
        <select className="input max-w-xs" name="c" defaultValue={sp.c ?? ""} aria-label="Course"><option value="">All courses</option>{courses?.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
        <button className="btn-ghost">Filter</button></form>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Student</th><th>Courses</th><th>Qualification</th><th>Skills</th><th>Applications</th><th>Standing</th></tr></thead>
          <tbody>{list.map((x) => (
            <tr key={x.id}><td><Link className="font-semibold text-navy hover:underline" href={`/placement-cell/students/${x.id}`}>{x.full_name || x.email}</Link><p className="muted text-xs">{x.phone ?? x.email}</p></td>
              <td className="text-xs">{x.courses.map((c) => <span key={c} className="block">{course(c)}{x.done.includes(c) ? " ✓" : ""}</span>)}</td>
              <td className="text-xs">{[x.qualification, x.specialization, x.college, x.graduation_year].filter(Boolean).join(" · ") || "-"}</td>
              <td className="max-w-56 text-xs">{x.skills ?? "-"}</td>
              <td>{x.apps.length}</td>
              <td><Status s={STANDING[x.standing][1]} label={STANDING[x.standing][0]} /></td></tr>))}</tbody></table>
        {!list.length ? <p className="muted p-5">No students here.</p> : null}
      </section>
      <p className="muted mt-2 text-xs">✓ = course completed. Qualification and skills come from the student&apos;s Profile and Career pages.</p>
    </>
  );
}
