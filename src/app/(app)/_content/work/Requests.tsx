import { cancelPurchase, reopenIssue, reportIssue, requestPurchase, updateIssue } from "@/app/actions/operations";
import { ISSUE_AREA, ISSUE_STATUS, PURCHASE_STATE, purchaseState, type IssueArea } from "@/lib/ops";
import { DocForm, DocList } from "../Docs";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import { paise, when } from "@/components/app/ui";
import { meFor } from "@/lib/auth";
import type { Ctx } from "./Ops";
import { has } from "@/lib/roles";

const H = "font-bold text-navy";
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className="label">{label}</span>{children}</label>;
const Pill = ({ v }: { v: readonly [string, string] }) => <span className={`pill ${v[1]}`}>{v[0]}</span>;

// Requests: ask Operations to buy something or fix something, follow what you asked for, and the issues given to you.
export async function Requests({ c }: { c: Ctx }) {
  const { me, today, sb, name } = c;
  const [{ data: buys }, { data: issues }] = await Promise.all([
    sb.from("purchase_requests").select("*").eq("requested_by", me).order("created_at", { ascending: false }).limit(50),
    sb.from("issues").select("*").or(`raised_by.eq.${me},assignee_id.eq.${me}`).order("created_at", { ascending: false }).limit(100),
  ]);
  const mine = (issues ?? []).filter((i) => i.raised_by === me), forMe = (issues ?? []).filter((i) => i.assignee_id === me && i.status !== "resolved");
  const buyId = crypto.randomUUID(), issueId = crypto.randomUUID();
  return (
    <>
      {forMe.length ? <section className="card mb-6"><h2 className={H}>Issues given to you ({forMe.length})</h2>
        <ul className="mt-2 divide-y divide-line">{forMe.map((i) => <li key={i.id} className="py-3 text-sm">
          <p><b className="text-navy">{i.title}</b> <Pill v={ISSUE_STATUS[i.status as keyof typeof ISSUE_STATUS]} /> <span className="muted">{ISSUE_AREA[i.area as IssueArea]}{i.place ? ` · ${i.place}` : ""} · from {name(i.raised_by)} · {when(i.created_at)}</span></p>
          {i.details ? <p className="text-slate-600">{i.details}</p> : null}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            {i.status === "open" ? <form action={updateIssue}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="act" value="doing" /><button className="btn-ghost !h-9">Start</button></form> : null}
            <form action={updateIssue} className="flex flex-1 flex-wrap items-end gap-2"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="act" value="resolve" />
              <input className="input !h-9 min-w-48 flex-1" name="resolution" maxLength={1000} required placeholder="What was done" aria-label={`What was done about ${i.title}`} /><button className="btn !h-9">Resolved</button></form>
          </div></li>)}</ul></section> : null}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <section className="card"><h2 className={H}>Request a purchase</h2>
          <p className="muted text-sm">Operations approves it, then Accounts buys it.</p>
          <form action={requestPurchase} className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><input type="hidden" name="id" value={buyId} />
            <div className="sm:col-span-2"><Field label="What do you need?"><input className="input" name="item" required maxLength={200} placeholder="e.g. HDMI cable for lab 2" /></Field></div>
            <Field label="How many"><input className="input" name="quantity" type="number" min={1} max={10000} defaultValue={1} required /></Field>
            <Field label="Rough cost in all (₹)"><input className="input" name="estimate" inputMode="decimal" required placeholder="e.g. 1200" /></Field>
            <Field label="Needed by (optional)"><input className="input" type="date" name="needed_by" min={today} /></Field>
            <div className="sm:col-span-2"><Field label="Why, and any details (optional)"><textarea className="input min-h-16" name="details" maxLength={2000} placeholder="Model, link, where it's for" /></Field></div>
            <div className="sm:col-span-2"><Uploader bucket="work-files" folder={`purchases/${buyId}`} name="quote_path" accept="image/*,application/pdf" label="Quote or photo (optional)" /></div>
            <div><button className="btn">Send request</button></div>
          </form></section>
        <section className="card"><h2 className={H}>Report an issue</h2>
          <p className="muted text-sm">Something broken or missing at work: Operations fixes it or gives it to the right person.</p>
          <form action={reportIssue} className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><input type="hidden" name="id" value={issueId} />
            <div className="sm:col-span-2"><Field label="What's wrong?"><input className="input" name="title" required maxLength={200} placeholder="e.g. Projector in lab 2 won't turn on" /></Field></div>
            <Field label="About"><select className="input" name="area" required defaultValue="">{[<option key="" value="" disabled>Pick one</option>, ...Object.entries(ISSUE_AREA).map(([k, l]) => <option key={k} value={k}>{l}</option>)]}</select></Field>
            <Field label="Where (optional)"><input className="input" name="place" maxLength={120} placeholder="Lab 2, front desk…" /></Field>
            <Field label="How urgent"><select className="input" name="priority" defaultValue="normal"><option value="high">Urgent: work is stuck</option><option value="normal">Normal</option><option value="low">Low: when there&apos;s time</option></select></Field>
            <div className="sm:col-span-2"><Field label="Details (optional)"><textarea className="input min-h-16" name="details" maxLength={2000} /></Field></div>
            <div className="sm:col-span-2"><Uploader bucket="work-files" folder={`issues/${issueId}`} name="photo_path" accept="image/*" label="Photo (optional)" /></div>
            <div><button className="btn">Report</button></div>
          </form></section>
      </div>

      <section className="card mb-6 overflow-x-auto p-0"><h2 className={`${H} px-5 pt-5`}>My purchase requests</h2>
        {buys?.length ? <table className="table mt-2"><thead><tr><th>Asked</th><th>What</th><th>Rough cost</th><th>Status</th><th /></tr></thead>
          <tbody>{buys.map((p) => { const s = purchaseState(p); return <tr key={p.id}><td className="whitespace-nowrap">{p.created_at.slice(0, 10)}</td>
            <td><p className="font-semibold">{p.quantity} × {p.item}</p>{p.needed_by ? <p className="muted text-xs">needed by {p.needed_by}</p> : null}</td><td>{paise(p.estimate)}</td>
            <td><Pill v={PURCHASE_STATE[s]} />{p.decision_note ? <p className="muted mt-1 text-xs">{p.decision_note}</p> : null}</td>
            <td>{s === "requested" ? <form action={cancelPurchase}><input type="hidden" name="id" value={p.id} /><Confirm message={`Cancel the request for ${p.item}?`} className="text-xs underline">Cancel</Confirm></form> : null}</td></tr>; })}</tbody></table>
          : <p className="muted p-5">Nothing asked for yet.</p>}
      </section>
      <section className="card overflow-x-auto p-0"><h2 className={`${H} px-5 pt-5`}>Issues I reported</h2>
        {mine.length ? <table className="table mt-2"><thead><tr><th>Reported</th><th>What</th><th>Status</th><th /></tr></thead>
          <tbody>{mine.map((i) => <tr key={i.id}><td className="whitespace-nowrap">{i.created_at.slice(0, 10)}</td>
            <td><p className="font-semibold">{i.title}</p><p className="muted text-xs">{ISSUE_AREA[i.area as IssueArea]}{i.place ? ` · ${i.place}` : ""}{i.assignee_id ? ` · with ${name(i.assignee_id)}` : ""}</p></td>
            <td><Pill v={ISSUE_STATUS[i.status as keyof typeof ISSUE_STATUS]} />{i.resolution ? <p className="muted mt-1 text-xs">{i.resolution}</p> : null}</td>
            <td>{i.status === "resolved" ? <form action={reopenIssue}><input type="hidden" name="id" value={i.id} /><button className="text-xs underline">Still a problem</button></form> : null}</td></tr>)}</tbody></table>
          : <p className="muted p-5">Nothing reported yet.</p>}
      </section>
      <p className="muted mt-3 text-xs">Requests to HR (a letter, an attendance fix) are on <a className="underline" href={meFor(c.role)}>My HR</a>.</p>
    </>
  );
}

// The document center: policies, forms, templates and guides for the whole team, plus your department's. Admins, HR and Operations add them.
export async function Documents({ c }: { c: Ctx }) {
  const { role, here, sb } = c;
  const [{ data: docs }, { data: depts }] = await Promise.all([
    sb.from("documents").select("*").is("company_id", null).order("category").order("title"),
    sb.from("departments").select("id, name").order("sort_order"),
  ]);
  const canEdit = role === "admin" || has(c.profile, "hr") || has(c.profile, "operations"), back = `${here}?tab=documents`;
  return (
    <>
      <section className="card mb-6"><h2 className={H}>Documents</h2>
        <p className="muted text-sm">Company policies, forms, templates and guides{canEdit ? "" : " for everyone and for your department"}. Your own documents (ID, payslips, letters) are on My HR.</p>
        <div className="mt-2"><DocList docs={docs ?? []} canEdit={canEdit} back={back} depts={depts ?? []} empty="No documents yet." /></div>
      </section>
      {canEdit ? <details className="card" open={!docs?.length}><summary className={`${H} cursor-pointer`}>Add a document</summary><DocForm back={back} depts={depts ?? []} /></details> : null}
    </>
  );
}
