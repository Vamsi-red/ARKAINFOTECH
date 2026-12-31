import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { referralCode, referralLink, referralRule, referralSteps } from "@/lib/referrals";
import { Empty, PageTitle, Status, day, paise } from "@/components/app/ui";
import Copy from "@/components/app/Copy";

export const metadata: Metadata = { title: "Refer a friend" };

export default async function Refer() {
  const { profile } = await requireStudent();
  const rule = await referralRule();
  const code = rule.enabled ? await referralCode({ id: profile.id, full_name: profile.full_name }, rule) : null;
  if (!code) return <><PageTitle title="Refer a friend" /><Empty>The referral programme isn&apos;t running right now. Check back soon.</Empty></>;
  // friends' names and courses sit behind other students' privacy rules, so read them server-side for this student only (first names)
  const { data: refs } = await createAdminClient().from("referrals")
    .select("id, reward, status, created_at, referred:profiles!referrals_referred_id_fkey(full_name), payments(courses(title))")
    .eq("referrer_id", profile.id).order("created_at", { ascending: false });
  const link = referralLink(code);
  const share = `I'm learning at Arka Infotech. Use my code ${code} for ₹${rule.discount.toLocaleString("en-IN")} off any course: ${link}`;
  const earned = (refs ?? []).reduce((a, r) => a + r.reward, 0), paid = (refs ?? []).filter((r) => r.status === "paid").reduce((a, r) => a + r.reward, 0);
  return (
    <>
      <PageTitle title="Refer a friend" sub={`Friends get ₹${rule.discount.toLocaleString("en-IN")} off any course. You earn ₹${rule.reward.toLocaleString("en-IN")} for each friend who joins.`} />
      <section className="card mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Your code</p>
          <p className="mt-1 font-mono text-3xl font-bold tracking-wider text-navy">{code}</p>
          <p className="muted mt-1 break-all text-xs">{link}</p></div>
        <div className="flex flex-wrap gap-2">
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener">Share on WhatsApp</a>
          <Copy text={link} className="btn-ghost" />
          <Copy text={code} label="Copy code" className="btn-ghost" />
        </div>
      </section>
      <h2 className="mb-3 font-bold text-navy">How it works</h2>
      <ol className="mb-6 grid gap-3 md:grid-cols-3">{referralSteps(rule).map(([t, d], i) => (
        <li key={t} className="card flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-mist font-bold text-brand-600">{i + 1}</span>
          <div><p className="font-semibold text-navy">{t}</p><p className="mt-1 text-sm text-slate-600">{d}</p></div></li>))}</ol>
      <section className="card mb-6 p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4"><h2 className="font-bold text-navy">Friends who joined</h2>
          {refs?.length ? <p className="muted text-sm">{paise(earned)} earned · {paise(paid)} paid to you</p> : null}</div>
        {refs?.length ? <table className="table mt-3"><thead><tr><th>Friend</th><th>Course</th><th>Joined</th><th>Your reward</th><th></th></tr></thead>
          <tbody>{refs.map((r) => <tr key={r.id}><td>{r.referred?.full_name?.split(" ")[0] || "A friend"}</td><td>{r.payments?.courses?.title ?? "-"}</td><td className="whitespace-nowrap">{day(r.created_at)}</td><td>{paise(r.reward)}</td>
            <td><Status s={r.status === "paid" ? "paid" : "pending"} label={r.status === "paid" ? "paid" : "to be paid"} /></td></tr>)}</tbody></table>
          : <p className="muted px-4 pt-2 pb-4 text-sm">No friends have joined with your code yet. Share it above to get started.</p>}
      </section>
      <section className="card text-sm"><h2 className="mb-2 font-bold text-navy">Good to know</h2>
        <ul className="list-disc space-y-1 pl-5 text-slate-600">
          <li>Your friend must use your code when they pay. It can&apos;t be added to a payment afterwards.</li>
          <li>Your own code won&apos;t work for your own courses.</li>
          <li>Keep your phone number up to date in <a className="text-brand-600 underline" href="/portal/profile">Settings</a> so our team can reach you about your reward.</li>
        </ul></section>
    </>
  );
}
