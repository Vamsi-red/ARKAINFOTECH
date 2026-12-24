import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Status, paise, when } from "@/components/app/ui";
import type { Area } from "./area";
import { workFor } from "@/lib/work";
import { niceDay } from "@/lib/hr";
import { leadNo, stageLabel } from "@/lib/stages";

export const metadata: Metadata = { title: "Search" };
type Hit = { href: string; title: string; sub: string; tag?: string };

// One box for everything: leads, students, receipts (admin only) and courses, batches, posts, trainers.
export async function Search({ searchParams, base }: { searchParams: Promise<{ q?: string }>; base: Area }) {
  const { profile } = await requireEditor(base);
  const raw = ((await searchParams).q ?? "").trim().slice(0, 80);
  const q = raw.replace(/[%,()*\\]/g, " ").trim();
  const admin = profile.role === "admin" && base === "/admin";
  const sb = await createClient();
  const like = `%${q}%`, digits = q.replace(/\D/g, "");
  const groups: [string, Hit[]][] = [];
  if (q.length >= 2) {
    const receipt = /^(arka-?)?\d{3,}$/i.test(q) ? Number(q.replace(/\D/g, "")) : null;
    const [leads, students, pays, courses, batches, posts, trainers, tasks, companies] = await Promise.all([
      admin ? sb.from("enquiries").select("id, name, phone, email, college, status, course_label, owner_id, lead_no").or(`name.ilike.${like},phone.ilike.%${digits || q}%,email.ilike.${like},college.ilike.${like}${/^L-?\d{1,9}$/i.test(q) ? `,lead_no.eq.${q.replace(/\D/g, "")}` : ""}`).order("created_at", { ascending: false }).limit(10) : null,
      admin ? sb.from("profiles").select("id, full_name, email, phone, role").or(`full_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`).limit(10) : null,
      admin ? sb.from("payments").select("id, amount, status, receipt_no, reference, created_at, profiles!payments_student_id_fkey(full_name)")
        .or(receipt ? `receipt_no.eq.${receipt}` : `reference.ilike.${like},razorpay_payment_id.ilike.${like},razorpay_order_id.ilike.${like}`).limit(10) : null,
      sb.from("courses").select("id, title, slug, published").ilike("title", like).limit(10),
      sb.from("batches").select("id, name, starts_on, courses(title)").ilike("name", like).limit(10),
      sb.from("posts").select("id, title, published").ilike("title", like).limit(10),
      sb.from("trainers").select("id, name, title").ilike("name", like).limit(10),
      sb.from("tasks").select("id, title, status, due_on, profiles!tasks_assignee_id_fkey(full_name, email)").ilike("title", like).order("created_at", { ascending: false }).limit(10),
      admin ? sb.from("companies").select("id, name, industry, city, contact_name").or(`name.ilike.${like},contact_name.ilike.${like},industry.ilike.${like}`).limit(10) : null,
    ]);
    if (leads?.data?.length) groups.push(["Leads", leads.data.map((l) => ({ href: `/admin/enquiries/${l.id}`, title: l.name, sub: [leadNo(l.lead_no), l.phone, l.email, l.college, l.course_label].filter(Boolean).join(" · "), tag: stageLabel(l.status, l.owner_id) }))]);
    if (students?.data?.length) groups.push(["People", students.data.map((s) => ({ href: s.role === "student" ? `/admin/students/${s.id}` : "/admin/team", title: s.full_name || s.email || "No name", sub: [s.email, s.phone].filter(Boolean).join(" · "), tag: s.role }))]);
    if (pays?.data?.length) groups.push(["Payments", pays.data.map((p) => ({ href: p.receipt_no ? `/receipt/${p.id}` : "/admin/payments", title: `${paise(p.amount)} · ${p.profiles?.full_name ?? ""}`, sub: [p.receipt_no ? `ARKA-${p.receipt_no}` : "", p.reference, when(p.created_at)].filter(Boolean).join(" · "), tag: p.status }))]);
    if (courses.data?.length) groups.push(["Courses", courses.data.map((c) => ({ href: `${base}/courses/${c.id}`, title: c.title, sub: `/courses/${c.slug}`, tag: c.published ? "published" : "draft" }))]);
    if (batches.data?.length) groups.push(["Batches", batches.data.map((b) => ({ href: admin ? `/admin/batches/${b.id}` : `${base}/batches`, title: `${b.courses?.title} · ${b.name}`, sub: `starts ${b.starts_on}` }))]);
    if (posts.data?.length) groups.push(["Blog posts", posts.data.map((p) => ({ href: `${base}/blog/${p.id}`, title: p.title, sub: "", tag: p.published ? "published" : "draft" }))]);
    if (tasks.data?.length) groups.push(["Tasks", tasks.data.map((t) => ({ href: `${workFor(profile.role)}#task-${t.id}`, title: t.title,
      sub: [t.profiles?.full_name || t.profiles?.email, t.due_on ? `due ${niceDay(t.due_on)}` : ""].filter(Boolean).join(" · "), tag: t.status === "todo" ? "to do" : t.status.replace("_", " ") }))]);
    if (companies?.data?.length) groups.push(["Companies", companies.data.map((c) => ({ href: `/placement-cell/companies/${c.id}`, title: c.name, sub: [c.industry, c.city, c.contact_name].filter(Boolean).join(" · ") }))]);
    if (trainers.data?.length) groups.push(["Trainers", trainers.data.map((t) => ({ href: `${base}/trainers`, title: t.name, sub: t.title ?? "" }))]);
  }
  return (
    <>
      <PageTitle title="Search" sub={admin ? "Leads, students, receipts, courses, batches, blog posts, trainers and tasks." : "Courses, batches, blog posts, trainers and tasks."} />
      <form className="card mb-6 flex gap-2" role="search"><input className="input" name="q" defaultValue={raw} autoFocus placeholder={admin ? "Name, phone, email, college, lead no. (L-1001), receipt no. (ARKA-1001), course…" : "Course, batch, post, trainer or task…"} aria-label="Search" /><button className="btn">Search</button></form>
      {q.length >= 2 && !groups.length ? <p className="muted card text-center">Nothing found for “{raw}”.</p> : null}
      <div className="space-y-6">{groups.map(([g, hits]) => (
        <section key={g} className="card p-0"><h2 className="px-5 pt-4 text-sm font-bold uppercase tracking-wide text-slate-500">{g}</h2>
          <ul className="mt-1 divide-y divide-line">{hits.map((h) => (
            <li key={h.href + h.title}><a className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-mist" href={h.href}>
              <span className="min-w-0"><span className="block truncate font-semibold text-navy">{h.title}</span>{h.sub ? <span className="block truncate text-sm text-slate-500">{h.sub}</span> : null}</span>
              {h.tag ? <Status s={h.tag} /> : null}</a></li>))}</ul></section>
      ))}</div>
    </>
  );
}
