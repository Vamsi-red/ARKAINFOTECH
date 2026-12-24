import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireLeads } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { leadScore } from "@/lib/sales-team";
import { PageTitle } from "@/components/app/ui";
import { OPEN_STAGES } from "@/lib/stages";

export const metadata: Metadata = { title: "Next lead" };
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();

// "Next lead" button: opens the most urgent of my leads. Order: checkout-hot, overdue follow-ups,
// untouched new leads (oldest first), then today's follow-ups by score; high priority first at each step. Leads called in the last 2 hours wait.
export default async function NextLead({ searchParams }: { searchParams: Promise<{ skip?: string }> }) {
  const { profile } = await requireLeads("/sales");
  const { skip } = await searchParams;
  const today = todayIST();
  const [{ data: leads }, { data: recent }] = await Promise.all([
    (await createClient()).from("enquiries").select("id, status, hot, source, created_at, college, email, next_follow_up, priority").eq("owner_id", profile.id)
      .in("status", OPEN_STAGES).or(`next_follow_up.is.null,next_follow_up.lte.${today}`).limit(500),
    createAdminClient().from("call_logs").select("enquiry_id").eq("user_id", profile.id).gte("created_at", hoursAgo(2)),
  ]);
  const wait = new Set([...(recent ?? []).map((c) => c.enquiry_id), skip ?? ""]);
  const rank = (l: NonNullable<typeof leads>[number]) =>
    l.hot ? 0 : l.next_follow_up && l.next_follow_up < today ? 1 : l.status === "new" ? 2 : 3;
  const next = (leads ?? []).filter((l) => !wait.has(l.id))
    .sort((a, b) => rank(a) - rank(b) || +(b.priority === "high") - +(a.priority === "high") || (rank(a) === 2 ? Date.parse(a.created_at) - Date.parse(b.created_at) : leadScore(b).points - leadScore(a).points))[0];
  if (next) redirect(`/sales/enquiries/${next.id}`);
  return (
    <>
      <PageTitle title="All caught up 🎉" sub="No leads need a call right now. Leads you called in the last 2 hours come back later." />
      <div className="card flex flex-wrap gap-3"><a className="btn" href="/sales/enquiries?owner=none&view=list">Pick up unassigned leads</a><a className="btn-ghost" href="/sales/add">Add a lead</a><a className="btn-ghost" href="/sales/collections">Chase collections</a></div>
    </>
  );
}
