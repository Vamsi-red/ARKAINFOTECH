import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { addHoliday, deleteHoliday } from "@/app/actions/hr";
import { niceDay } from "@/lib/hr";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Holidays" };

export default async function Holidays({ searchParams }: { searchParams: Promise<{ year?: string; ok?: string; error?: string }> }) {
  await requireHr();
  const sp = await searchParams, today = todayIST();
  const year = /^\d{4}$/.test(sp.year ?? "") ? sp.year! : today.slice(0, 4);
  const { data: hols } = await (await createClient()).from("holidays").select("*").gte("day", `${year}-01-01`).lte("day", `${year}-12-31`).order("day");
  return (
    <>
      <PageTitle title={`Holidays ${year}`} sub="Everyone sees coming holidays on their My HR page. Holidays inside a leave request aren't counted as leave days, and nobody is marked absent on them." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-4 flex gap-3 text-sm"><Link className="text-brand-600 underline" href={`/hr/holidays?year=${Number(year) - 1}`}>← {Number(year) - 1}</Link><Link className="text-brand-600 underline" href={`/hr/holidays?year=${Number(year) + 1}`}>{Number(year) + 1} →</Link></div>
      <form action={addHoliday} className="card mb-6 flex flex-wrap items-end gap-3">
        <label className="block"><span className="label">Date</span><input className="input" type="date" name="day" required /></label>
        <label className="block min-w-56 flex-1"><span className="label">Name</span><input className="input" name="name" required maxLength={80} placeholder="e.g. Diwali" /></label>
        <button className="btn">Add holiday</button>
      </form>
      <div className="card p-0">{hols?.length ? <ul className="divide-y divide-line">{hols.map((h) => (
        <li key={h.day} className={`flex items-center justify-between gap-3 px-5 py-3 ${h.day < today ? "text-slate-400" : ""}`}><span><b className={h.day < today ? "" : "text-navy"}>{h.name}</b> · {niceDay(h.day)}</span>
          <form action={deleteHoliday}><input type="hidden" name="day" value={h.day} /><Confirm message={`Remove ${h.name}?`} className="text-sm text-red-600 underline">Remove</Confirm></form></li>))}</ul>
        : <p className="muted p-5 text-sm">No holidays added for {year} yet.</p>}</div>
    </>
  );
}
