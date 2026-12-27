import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageTitle, Status, paise, when } from "@/components/app/ui";
import { workFor } from "@/lib/work";
import { niceDay, STAFF_ROLES } from "@/lib/hr";
import { leadNo, stageLabel } from "@/lib/stages";
import { ROLE_LABEL } from "@/lib/org";
import { INVOICE_STATUS, invoiceNo } from "@/lib/invoices";
import { DOC_CATEGORY, ISSUE_STATUS, PURCHASE_STATE, purchaseState, type DocCategory } from "@/lib/ops";
import { has } from "@/lib/roles";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Search" };
type Hit = { href: string; title: string; sub: string; tag?: string };
type Group = [string, Hit[]];

// One box in every staff portal. Everyone finds their tasks, projects, documents and people on the team; each role also finds
// its own things (leads for sales, batch students for trainers, payments for Accounts…). Reads go through RLS, except where
// noted: those lists are limited to what the role may see before the service key reads them.
const AREA_ROLE: Record<string, string> = { "/hr": "hr", "/accounts": "accounts", "/placement-cell": "placement", "/operations": "operations", "/manager": "manager", "/trainer": "trainer" };

export async function Search({ searchParams, base }: { searchParams: Promise<{ q?: string }>; base: string }) {
  const { user, profile } = await requireStaff();
  const raw = ((await searchParams).q ?? "").trim().slice(0, 80);
  const q = raw.replace(/[%,()*\\]/g, " ").trim();
  // In an extra area (say HR for a trainer who also does HR), search as that role; everywhere else as their main role.
  const area = AREA_ROLE[base], role = profile.role !== "admin" && area && has(profile, area) ? area : profile.role, admin = role === "admin", work = workFor(profile.role);
  const sb = await createClient(), db = createAdminClient();
  const like = `%${q}%`, digits = q.replace(/\D/g, "");
  const groups: Group[] = [];
  const add = (name: string, hits: Hit[] | undefined | null) => { if (hits?.length) groups.push([name, hits]); };
  if (q.length >= 2) {
    const receipt = /^(arka-?)?\d{3,9}$/i.test(q) ? Number(q.replace(/\D/g, "")) : null;
    const isRole = (...r: string[]) => admin || r.includes(role);
    const [tasks, projects, docs, team, leads, people, pays, courses, batches, posts, trainers, companies, vendors] = await Promise.all([
      sb.from("tasks").select("id, title, status, due_on, profiles!tasks_assignee_id_fkey(full_name, email)").ilike("title", like).order("created_at", { ascending: false }).limit(10),
      sb.from("projects").select("id, name, status").ilike("name", like).limit(10),
      sb.from("documents").select("id, title, category, company_id, companies(name)").or(`title.ilike.${like},description.ilike.${like}`).limit(10),
      admin ? null : sb.from("profiles").select("id, full_name, email, phone, role, designation").in("role", [...STAFF_ROLES]).or(`full_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`).limit(10),
      isRole("counsellor") ? sb.from("enquiries").select("id, name, phone, email, college, status, course_label, owner_id, lead_no").or(`name.ilike.${like},phone.ilike.%${digits || q}%,email.ilike.${like},college.ilike.${like}${/^L-?\d{1,9}$/i.test(q) ? `,lead_no.eq.${q.replace(/\D/g, "")}` : ""}`).order("created_at", { ascending: false }).limit(10) : null,
      admin ? sb.from("profiles").select("id, full_name, email, phone, role").or(`full_name.ilike.${like},email.ilike.${like},student_code.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`).limit(10) : null,
      isRole("accounts") ? Promise.all([ // Accounts and admins only: by receipt no. or reference, and by the student's name
        db.from("payments").select("id, amount, status, receipt_no, reference, created_at, profiles!payments_student_id_fkey(full_name)")
          .or(`${receipt ? `receipt_no.eq.${receipt},` : ""}reference.ilike.${like},razorpay_payment_id.ilike.${like},razorpay_order_id.ilike.${like}`).order("created_at", { ascending: false }).limit(10),
        receipt ? Promise.resolve({ data: [] }) : db.from("payments").select("id, amount, status, receipt_no, reference, created_at, profiles!payments_student_id_fkey!inner(full_name)")
          .ilike("profiles.full_name", like).order("created_at", { ascending: false }).limit(10),
      ]).then(([a, b]) => ({ data: [...(a.data ?? []), ...(b.data ?? [])].filter((p, i, all) => all.findIndex((x) => x.id === p.id) === i).slice(0, 15) })) : null,
      isRole("manager", "counsellor") ? sb.from("courses").select("id, title, slug, published").ilike("title", like).limit(10) : null,
      isRole("manager") ? sb.from("batches").select("id, name, starts_on, courses(title)").ilike("name", like).limit(10) : null,
      isRole("manager") ? sb.from("posts").select("id, title, published").ilike("title", like).limit(10) : null,
      isRole("manager") ? sb.from("trainers").select("id, name, title").ilike("name", like).limit(10) : null,
      isRole("placement") ? sb.from("companies").select("id, name, industry, city, contact_name").or(`name.ilike.${like},contact_name.ilike.${like},industry.ilike.${like}`).limit(10) : null,
      isRole("accounts") ? sb.from("vendors").select("id, name, kind, gstin, active").or(`name.ilike.${like},kind.ilike.${like},gstin.ilike.${like}`).limit(10) : null,
    ]);
    add("Leads", leads?.data?.map((l) => ({ href: `${admin ? "/admin" : "/sales"}/enquiries/${l.id}`, title: l.name, sub: [leadNo(l.lead_no), l.phone, l.email, l.college, l.course_label].filter(Boolean).join(" · "), tag: stageLabel(l.status, l.owner_id) })));
    add("People", people?.data?.map((s) => ({ href: s.role === "student" ? `/admin/students/${s.id}` : `/admin/team/${s.id}`, title: s.full_name || s.email || "No name", sub: [s.email, s.phone].filter(Boolean).join(" · "), tag: s.role })));
    add("Payments", pays?.data?.map((p) => ({ href: p.receipt_no ? `/receipt/${p.id}` : admin ? "/admin/payments" : "/accounts/payments", title: `${paise(p.amount)} · ${p.profiles?.full_name ?? ""}`, sub: [p.receipt_no ? `ARKA-${p.receipt_no}` : "", p.reference, when(p.created_at)].filter(Boolean).join(" · "), tag: p.status })));
    add("Courses", courses?.data?.filter((c) => role !== "counsellor" || c.published).map((c) => ({ href: role === "counsellor" ? `/courses/${c.slug}` : `${base}/courses/${c.id}`, title: c.title, sub: `/courses/${c.slug}`, tag: role === "counsellor" ? undefined : c.published ? "published" : "draft" })));
    add("Batches", batches?.data?.map((b) => ({ href: admin ? `/admin/batches/${b.id}` : `${base}/batches`, title: `${b.courses?.title} · ${b.name}`, sub: `starts ${dayLabel(b.starts_on)}` })));
    add("Blog posts", posts?.data?.map((p) => ({ href: `${admin ? "/admin" : base}/blog/${p.id}`, title: p.title, sub: "", tag: p.published ? "published" : "draft" })));

    // Trainers: their own batches and the students in them (service key, limited to the trainer's batches).
    if (role === "trainer") {
      const { data: mine } = await db.from("batches").select("id, name, starts_on, courses(title)").eq("trainer_id", user.id);
      const hit = (mine ?? []).filter((b) => `${b.name} ${b.courses?.title}`.toLowerCase().includes(q.toLowerCase()));
      add("My batches", hit.map((b) => ({ href: `/trainer/batches/${b.id}`, title: `${b.courses?.title} · ${b.name}`, sub: `starts ${dayLabel(b.starts_on)}` })));
      if (mine?.length) {
        const { data: st } = await db.from("enrolments").select("batch_id, profiles!enrolments_student_id_fkey!inner(id, full_name, email, phone)").in("batch_id", mine.map((b) => b.id)).eq("status", "active")
          .or(`full_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`, { referencedTable: "profiles" }).limit(10);
        add("Students in my batches", (st ?? []).map((e) => ({ href: `/trainer/batches/${e.batch_id}?tab=students`, title: e.profiles.full_name || e.profiles.email || "Student", sub: [e.profiles.email, (mine ?? []).find((b) => b.id === e.batch_id)?.name].filter(Boolean).join(" · ") })));
      }
    }
    // HR: candidates. Placements: students (service key, Placements and admins only) and openings.
    if (isRole("hr")) {
      const { data } = await sb.from("candidates").select("id, full_name, email, phone, role, stage").or(`full_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`).limit(10);
      add("Candidates", data?.map((c) => ({ href: `/hr/hiring/${c.id}`, title: c.full_name, sub: [c.role, c.email, c.phone].filter(Boolean).join(" · "), tag: c.stage })));
    }
    if (isRole("placement")) {
      const [{ data: st }, { data: op }] = await Promise.all([
        role === "placement" ? db.from("profiles").select("id, full_name, email, phone").eq("role", "student").eq("is_demo", false).or(`full_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`).limit(10) : Promise.resolve({ data: [] }),
        sb.from("openings").select("id, title, status, companies(name)").ilike("title", like).limit(10),
      ]);
      add("Students", st?.map((s) => ({ href: `/placement-cell/students/${s.id}`, title: s.full_name || s.email || "Student", sub: [s.email, s.phone].filter(Boolean).join(" · ") })));
      add("Openings", op?.map((o) => ({ href: `/placement-cell/openings/${o.id}`, title: o.title, sub: o.companies?.name ?? "", tag: o.status })));
    }
    add("Companies", companies?.data?.map((c) => ({ href: `/placement-cell/companies/${c.id}`, title: c.name, sub: [c.industry, c.city, c.contact_name].filter(Boolean).join(" · ") })));
    add("Vendors", vendors?.data?.map((v) => ({ href: `/accounts/vendors/${v.id}`, title: v.name, sub: [v.kind, v.gstin].filter(Boolean).join(" · "), tag: v.active ? undefined : "inactive" })));
    if (isRole("accounts")) { // invoices by customer, or by number (ARKA/26-27/0007, 26-27/7 or just 7)
      const m = raw.match(/(?:(\d{2})-\d{2}\/)?0*(\d{1,5})$/), fy = m?.[1] ? 2000 + Number(m[1]) : null;
      const { data } = await sb.from("invoices").select("id, fy, number, customer_name, total, status").or(`customer_name.ilike.${like}${m ? `,and(number.eq.${m[2]}${fy ? `,fy.eq.${fy}` : ""})` : ""}`).order("invoice_date", { ascending: false }).limit(10);
      add("Invoices", data?.map((i) => ({ href: `/invoice/${i.id}`, title: `${invoiceNo(i.fy, i.number)} · ${i.customer_name}`, sub: paise(i.total), tag: INVOICE_STATUS[i.status]?.[0] })));
    }
    // Operations: departments, purchase requests and issues.
    if (isRole("operations")) {
      const [{ data: dp }, { data: pr }, { data: is }] = await Promise.all([
        sb.from("departments").select("id, name").ilike("name", like).limit(10),
        sb.from("purchase_requests").select("id, item, quantity, status, expense_id, created_at").ilike("item", like).order("created_at", { ascending: false }).limit(10),
        sb.from("issues").select("id, title, status, place, created_at").or(`title.ilike.${like},place.ilike.${like}`).order("created_at", { ascending: false }).limit(10),
      ]);
      add("Departments", dp?.map((d) => ({ href: `/operations/departments/${d.id}`, title: d.name, sub: "" })));
      add("Purchase requests", pr?.map((p) => { const s = purchaseState(p); return { href: `/operations/purchases${s === "requested" ? "" : `?tab=${s === "rejected" || s === "cancelled" ? "closed" : s}`}#p-${p.id}`, title: `${p.quantity} × ${p.item}`, sub: p.created_at.slice(0, 10), tag: PURCHASE_STATE[s][0] }; }));
      add("Issues", is?.map((i) => ({ href: `/operations/issues${i.status === "resolved" ? "?tab=resolved" : ""}#i-${i.id}`, title: i.title, sub: [i.place, i.created_at.slice(0, 10)].filter(Boolean).join(" · "), tag: ISSUE_STATUS[i.status as keyof typeof ISSUE_STATUS]?.[0] })));
    }
    add("Tasks", tasks.data?.map((t) => ({ href: `${work}#task-${t.id}`, title: t.title, sub: [t.profiles?.full_name || t.profiles?.email, t.due_on ? `due ${niceDay(t.due_on)}` : ""].filter(Boolean).join(" · "), tag: t.status === "todo" ? "to do" : t.status.replace("_", " ") })));
    add("Projects", projects.data?.map((p) => ({ href: `${work}?project=${p.id}`, title: p.name, sub: "", tag: p.status === "done" ? "finished" : undefined })));
    add("Documents", docs.data?.map((d) => ({ href: d.company_id ? `/placement-cell/companies/${d.company_id}#documents` : `${work}?tab=documents`, title: d.title, sub: d.company_id ? d.companies?.name ?? "" : DOC_CATEGORY[d.category as DocCategory] ?? d.category })));
    add("Team", team?.data?.map((p) => ({ href: role === "hr" ? `/hr/employees/${p.id}` : p.email ? `mailto:${p.email}` : `${work}`, title: p.full_name || p.email || "No name",
      sub: [p.designation || ROLE_LABEL[p.role], p.email, p.phone].filter(Boolean).join(" · ") })));
    add("Trainers", trainers?.data?.map((t) => ({ href: `${admin ? "/admin" : base}/trainers`, title: t.name, sub: t.title ?? "" })));
  }
  const what: Record<string, string> = {
    admin: "Leads, people, receipts, courses, batches, posts, companies, vendors, tasks, projects and documents.", manager: "Courses, batches, blog posts, trainers, tasks, projects, documents and the team.",
    counsellor: "Your leads, courses, tasks, projects, documents and the team.", trainer: "Your batches and their students, tasks, projects, documents and the team.",
    hr: "The team, candidates, tasks, projects and documents.", accounts: "Payments (receipt no., reference or student), invoices, vendors, tasks, projects, documents and the team.",
    placement: "Students, companies, openings, company documents, tasks and the team.", operations: "Departments, purchase requests, issues, tasks, projects, documents and the team.",
  };
  return (
    <>
      <PageTitle title="Search" sub={what[role] ?? "Tasks, projects, documents and the team."} />
      <form className="card mb-6 flex gap-2" role="search"><input className="input" name="q" defaultValue={raw} autoFocus placeholder="Name, phone, email, title…" aria-label="Search" /><button className="btn">Search</button></form>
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
