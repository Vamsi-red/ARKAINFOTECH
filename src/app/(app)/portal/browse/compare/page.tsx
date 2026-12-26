import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCourses, getTracks, modules, type Course } from "@/lib/catalog";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { PageTitle, inr } from "@/components/app/ui";

export const metadata: Metadata = { title: "Compare courses" };

export default async function Compare({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const { profile } = await requireStudent();
  const picked = [...new Set([(await searchParams).c ?? []].flat())];
  const [all, tracks] = await Promise.all([getCourses(), getTracks()]);
  const list = picked.map((s) => all.find((c) => c.slug === s)).filter((c): c is Course => !!c).slice(0, 3);
  const back = <a className="underline" href="/portal/browse">← Browse courses</a>;
  if (list.length < 2) return (<><PageTitle title="Compare courses" sub={back} /><p className="card muted">Tick two or three courses on the browse page, then press Compare.</p></>);
  const sb = await createClient(), ids = list.map((c) => c.id);
  const [{ data: batches }, { data: reviews }, { data: mine }] = await Promise.all([
    sb.from("batches").select("course_id, name, starts_on, schedule").in("course_id", ids).eq("published", true).gte("starts_on", todayIST()).order("starts_on"),
    sb.from("testimonials").select("course_id, rating").in("course_id", ids).eq("published", true).not("rating", "is", null),
    sb.from("enrolments").select("course_id").eq("student_id", profile.id).eq("status", "active"),
  ]);
  const rating = (id: string) => { const r = (reviews ?? []).filter((x) => x.course_id === id); return r.length ? `${(r.reduce((a, x) => a + (x.rating ?? 0), 0) / r.length).toFixed(1)}/5 (${r.length} review${r.length === 1 ? "" : "s"})` : "No reviews yet"; };
  const rows: [string, (c: Course) => ReactNode][] = [
    ["Track", (c) => tracks.find((t) => t.slug === c.track)?.name ?? "-"],
    ["Mode", (c) => c.mode],
    ["Duration", (c) => c.duration || "-"],
    ["Fee", (c) => <><b>{inr(c.fee)}</b>{c.original_fee && c.original_fee > c.fee ? <s className="ml-2 text-slate-400">{inr(c.original_fee)}</s> : null}</>],
    ["Next batch", (c) => { const b = (batches ?? []).find((x) => x.course_id === c.id); return b ? `${niceDay(b.starts_on)}${b.schedule ? ` · ${b.schedule}` : ""}` : "None scheduled yet"; }],
    ["Rating", (c) => rating(c.id)],
    ["Skills", (c) => c.skills.length ? <span className="flex flex-wrap gap-1">{c.skills.map((s) => <span key={s} className="pill bg-mist text-navy">{s}</span>)}</span> : "-"],
    ["Included", (c) => <ul className="list-disc pl-4">{c.included.map((i) => <li key={i}>{i}</li>)}</ul>],
    ["Syllabus", (c) => { const m = modules(c); return m.length ? <ol className="list-decimal pl-4">{m.map((x, i) => <li key={i}>{x.title}</li>)}</ol> : "-"; }],
  ];
  const owned = new Set((mine ?? []).map((m) => m.course_id));
  return (
    <>
      <PageTitle title="Compare courses" sub={back} />
      <div className="card overflow-x-auto p-0"><table className="table text-sm">
        <thead><tr><th className="w-32"><span className="sr-only">Detail</span></th>{list.map((c) => <th key={c.id} className="min-w-52 normal-case"><span className="text-base text-navy">{c.title}</span></th>)}</tr></thead>
        <tbody>{rows.map(([label, cell]) => <tr key={label} className="align-top"><th scope="row" className="text-xs">{label}</th>{list.map((c) => <td key={c.id}>{cell(c)}</td>)}</tr>)}
          <tr><th scope="row"><span className="sr-only">Actions</span></th>{list.map((c) => <td key={c.id}><div className="flex flex-wrap items-center gap-3">
            {owned.has(c.id) ? <a className="btn-ghost" href={`/portal/courses/${c.slug}`}>Open</a> : <a className="btn" href={`/checkout/${c.slug}`}>Buy now</a>}
            <a className="text-slate-500 underline" href={`/courses/${c.slug}`}>Full details</a></div></td>)}</tr></tbody></table></div>
    </>
  );
}
