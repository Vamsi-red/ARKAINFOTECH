import Link from "next/link";
import { meFor } from "@/lib/auth";
import { approvalLimits, overLimit } from "@/lib/rules";
import { LEAVE_KINDS, REQUEST_KINDS, niceDay } from "@/lib/hr";
import { paise, when } from "@/components/app/ui";
import type { Ctx } from "./Ops";
import { has } from "@/lib/roles";

type Item = { kind: string; title: string; who?: string; amount?: number; since: string; href: string; flag?: string };
const LEAVE: Record<string, string> = LEAVE_KINDS, REQ: Record<string, string> = REQUEST_KINDS;
const days = (l: { from_day: string; to_day: string; half_day: boolean }) => (l.from_day === l.to_day ? niceDay(l.from_day) : `${niceDay(l.from_day)} – ${niceDay(l.to_day)}`) + (l.half_day ? " (half day)" : "");

// One place for every decision waiting on this person (by their role, the same rules as the inbox on Tasks),
// and everything they asked for that's still open. Each row opens the page where it's decided.
export async function Approvals({ c }: { c: Ctx }) {
  const { me, profile, role, isAdmin, name, here, db, sb } = c;
  const isHr = isAdmin || has(profile, "hr"), isFinance = isAdmin || has(profile, "accounts"), isOps = isAdmin || has(profile, "operations");
  const isSalesLead = role === "counsellor" && profile.sales_level !== "bda", none = Promise.resolve({ data: [] as never[] });
  const [lim, tree, mgrLeave, hrLeave, links, cash, claims, buys, refunds, courses, posts, hrReqs, resigns,
    myLeave, myClaims, myBuys, myReqs, myLinks, myResign] = await Promise.all([
    approvalLimits(), isSalesLead ? sb.rpc("my_sales_tree").then((r) => r.data ?? []) : Promise.resolve([] as string[]),
    db.from("leave_requests").select("id, user_id, kind, from_day, to_day, half_day, created_at").eq("manager_id", me).eq("status", "manager"),
    isHr ? db.from("leave_requests").select("id, user_id, kind, from_day, to_day, half_day, created_at").eq("status", "hr").neq("user_id", me) : none,
    isAdmin || isSalesLead ? db.from("registration_links").select("code, name, fee, created_by, created_at").eq("approval", "needed").eq("cancelled", false) : none,
    isFinance ? db.from("cash_logs").select("id, amount, method, logged_by, created_at, profiles!cash_logs_student_id_fkey(full_name, email)").eq("status", "pending") : none,
    isFinance ? db.from("expenses").select("id, amount, category, description, claimed_by, created_at").eq("status", "submitted").neq("claimed_by", me) : none,
    isOps ? db.from("purchase_requests").select("id, item, quantity, estimate, requested_by, created_at").eq("status", "requested").neq("requested_by", me) : none,
    isFinance ? db.from("refunds").select("id, amount, reason, status, requested_by, created_at").in("status", ["pending", "requested"]) : none,
    isAdmin ? db.from("courses").select("id, title, review_at").not("review_at", "is", null) : none,
    isAdmin ? db.from("posts").select("id, title, review_at").not("review_at", "is", null) : none,
    isHr ? db.from("hr_requests").select("id, user_id, kind, created_at").eq("status", "open").neq("user_id", me) : none,
    isHr ? db.from("resignations").select("id, user_id, last_day_asked, created_at").eq("status", "submitted").neq("user_id", me) : none,
    db.from("leave_requests").select("id, kind, from_day, to_day, half_day, status, created_at").eq("user_id", me).in("status", ["manager", "hr"]),
    db.from("expenses").select("id, amount, category, description, status, created_at").eq("claimed_by", me).in("status", ["submitted", "approved"]),
    db.from("purchase_requests").select("id, item, quantity, estimate, status, expense_id, created_at").eq("requested_by", me).in("status", ["requested", "approved"]).is("expense_id", null),
    db.from("hr_requests").select("id, kind, created_at").eq("user_id", me).eq("status", "open"),
    db.from("registration_links").select("code, name, fee, created_at").eq("created_by", me).eq("approval", "needed").eq("cancelled", false),
    db.from("resignations").select("id, last_day_asked, created_at").eq("user_id", me).eq("status", "submitted"),
  ]);
  const me_ = meFor(role);
  const waiting: Item[] = [
    ...(mgrLeave.data ?? []).map((l) => ({ kind: "Leave", title: `${LEAVE[l.kind] ?? l.kind} · ${days(l)}`, who: name(l.user_id), since: l.created_at, href: here })),
    ...(hrLeave.data ?? []).map((l) => ({ kind: "Leave (HR)", title: `${LEAVE[l.kind] ?? l.kind} · ${days(l)}`, who: name(l.user_id), since: l.created_at, href: "/hr/leave" })),
    ...(links.data ?? []).filter((l) => isAdmin || (l.created_by && tree.includes(l.created_by))).map((l) => ({ kind: "Discount", title: `Fee link for ${l.name ?? "a lead"}`, who: name(l.created_by), amount: l.fee, since: l.created_at, href: isAdmin ? "/admin/sales#approvals" : "/sales/team#approvals" })),
    ...(cash.data ?? []).map((x) => ({ kind: "Cash payment", title: `${x.profiles?.full_name || x.profiles?.email || "A student"} · ${x.method}`, who: name(x.logged_by), amount: x.amount, since: x.created_at, href: isAdmin ? "/admin/dues#cash" : "/accounts/dues#cash" })),
    ...(claims.data ?? []).map((e) => ({ kind: "Expense claim", title: `${e.category}: ${e.description}`, who: name(e.claimed_by), amount: e.amount, since: e.created_at, href: "/accounts/expenses#claims", flag: overLimit(lim, "expense", e.amount, isAdmin) ? "an admin approves" : undefined })),
    ...(buys.data ?? []).map((p) => ({ kind: "Purchase", title: `${p.quantity} × ${p.item}`, who: name(p.requested_by), amount: p.estimate, since: p.created_at, href: "/operations/purchases", flag: overLimit(lim, "purchase", p.estimate, isAdmin) ? "an admin approves" : undefined })),
    ...(refunds.data ?? []).map((r) => r.status === "requested" ? { kind: "Refund request", title: r.reason, who: "A student", amount: r.amount, since: r.created_at, href: "/accounts/refunds#requests" }
      : { kind: "Refund to pay", title: r.reason, who: name(r.requested_by), amount: r.amount, since: r.created_at, href: "/accounts/refunds", flag: overLimit(lim, "refund", r.amount, isAdmin) ? "an admin pays" : undefined }),
    ...(courses.data ?? []).map((x) => ({ kind: "Course", title: `${x.title} · to go live`, since: x.review_at!, href: "/admin/courses" })),
    ...(posts.data ?? []).map((x) => ({ kind: "Blog post", title: `${x.title} · to go live`, since: x.review_at!, href: "/admin/blog" })),
    ...(hrReqs.data ?? []).map((r) => ({ kind: "Request to HR", title: REQ[r.kind] ?? r.kind, who: name(r.user_id), since: r.created_at, href: "/hr/requests" })),
    ...(resigns.data ?? []).map((r) => ({ kind: "Resignation", title: r.last_day_asked ? `Asks to leave on ${niceDay(r.last_day_asked)}` : "Resignation", who: name(r.user_id), since: r.created_at, href: "/hr/exits" })),
  ].sort((a, b) => a.since.localeCompare(b.since)); // oldest first: they've waited longest
  const asked: (Item & { state: string })[] = [
    ...(myLeave.data ?? []).map((l) => ({ kind: "Leave", title: `${LEAVE[l.kind] ?? l.kind} · ${days(l)}`, since: l.created_at, href: `${me_}#leave`, state: l.status === "manager" ? "With your manager" : "With HR" })),
    ...(myClaims.data ?? []).map((e) => ({ kind: "Expense claim", title: `${e.category}: ${e.description}`, amount: e.amount, since: e.created_at, href: `${me_}#claims`, state: e.status === "submitted" ? "Waiting for approval" : "Approved · to be paid" })),
    ...(myBuys.data ?? []).map((p) => ({ kind: "Purchase", title: `${p.quantity} × ${p.item}`, amount: p.estimate, since: p.created_at, href: `${here}?tab=requests`, state: p.status === "requested" ? "Waiting for approval" : "Approved · to buy" })),
    ...(myReqs.data ?? []).map((r) => ({ kind: "Request to HR", title: REQ[r.kind] ?? r.kind, since: r.created_at, href: `${me_}#requests`, state: "Waiting for HR" })),
    ...(myLinks.data ?? []).map((l) => ({ kind: "Discount", title: `Fee link for ${l.name ?? "a lead"}`, amount: l.fee, since: l.created_at, href: "/sales/enquiries", state: "Waiting for your lead or an admin" })),
    ...(myResign.data ?? []).map((r) => ({ kind: "Resignation", title: r.last_day_asked ? `Last day asked: ${niceDay(r.last_day_asked)}` : "Resignation", since: r.created_at, href: `${me_}#exit`, state: "Waiting for HR" })),
  ].sort((a, b) => b.since.localeCompare(a.since));
  const row = (i: Item, extra?: string) => (
    <li key={`${i.kind}${i.since}${i.title}`}><Link href={i.href} className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-2 py-3 hover:bg-mist">
      <span className="basis-full sm:basis-auto"><span className="pill bg-mist text-slate-700">{i.kind}</span></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold text-navy">{i.title}</span>
        <span className="muted block text-xs">{[i.who, `since ${when(i.since)}`, extra].filter(Boolean).join(" · ")}</span></span>
      {i.amount != null ? <span className="font-semibold">{paise(i.amount)}</span> : null}
      {i.flag ? <span className="pill bg-amber-50 text-amber-800">Over the limit: {i.flag}</span> : null}</Link></li>);
  return (
    <div className="space-y-6">
      <section className="card">
        <h2 className="font-bold text-navy">Waiting for you{waiting.length ? <span className="ml-2 text-sm font-normal text-slate-500">{waiting.length}</span> : null}</h2>
        <p className="muted text-sm">Oldest first. Open one to decide it.</p>
        {waiting.length ? <ul className="mt-2 divide-y divide-line">{waiting.map((i) => row(i))}</ul> : <p className="muted mt-3 text-sm">Nothing to approve right now.</p>}
      </section>
      <section className="card">
        <h2 className="font-bold text-navy">What you asked for</h2>
        <p className="muted text-sm">Still open. You&apos;re told by bell (and email, if it&apos;s on) when each is decided.</p>
        {asked.length ? <ul className="mt-2 divide-y divide-line">{asked.map((i) => row(i, i.state))}</ul> : <p className="muted mt-3 text-sm">Nothing waiting.</p>}
      </section>
    </div>
  );
}
