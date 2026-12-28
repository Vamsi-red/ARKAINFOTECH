import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/app/ui";
import type { Area } from "./area";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Calendar" };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const todayStr = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Month view of batch starts/ends and classes, plus how full each upcoming batch is.
export async function Calendar({ searchParams, base }: { searchParams: Promise<{ m?: string }>; base: Area }) {
  await requireEditor(base);
  const m = (await searchParams).m, today = todayStr();
  const [y, mo] = (m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7)).split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1)), last = new Date(Date.UTC(y, mo, 0));
  const sb = await createClient();
  const [{ data: batches }, { data: sessions }, { data: upcoming }] = await Promise.all([
    sb.from("batches").select("id, name, starts_on, ends_on, courses(title)").or(`and(starts_on.gte.${ymd(first)},starts_on.lte.${ymd(last)}),and(ends_on.gte.${ymd(first)},ends_on.lte.${ymd(last)})`),
    sb.from("class_sessions").select("starts_at, title, batch_id, batches(name, courses(title))").is("cancelled_at", null).gte("starts_at", `${ymd(first)}T00:00:00+05:30`).lte("starts_at", `${ymd(last)}T23:59:59+05:30`).order("starts_at"),
    sb.from("batches").select("id, name, starts_on, seats, published, courses(title)").gte("starts_on", today).order("starts_on").limit(20),
  ]);
  const fill = await Promise.all((upcoming ?? []).map(async (b) => ({ ...b, taken: (await sb.rpc("seats_taken", { b: b.id })).data ?? 0 })));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const cells = [...Array(lead).fill(null), ...Array.from({ length: last.getUTCDate() }, (_, i) => ymd(new Date(Date.UTC(y, mo - 1, i + 1))))];
  const shift = (n: number) => ymd(new Date(Date.UTC(y, mo - 1 + n, 1))).slice(0, 7);
  const batchLink = (id: string) => (base === "/admin" ? `/admin/batches/${id}` : `${base}/batches`);
  const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  return (
    <>
      <PageTitle title="Calendar" sub="Batch start and end dates and every scheduled class. Seat fill for upcoming batches is on the right.">
        <div className="flex items-center gap-2"><a className="btn-ghost" href={`${base}/calendar?m=${shift(-1)}`}>←</a>
          <b className="min-w-36 text-center text-navy">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
          <a className="btn-ghost" href={`${base}/calendar?m=${shift(1)}`}>→</a></div>
      </PageTitle>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section className="card overflow-x-auto p-3">
          <div className="grid min-w-[700px] grid-cols-7 gap-1 text-xs">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-1 pb-1 font-semibold text-slate-500">{d}</div>)}
            {cells.map((d, i) => d ? (
              <div key={d} className={`min-h-24 rounded-lg p-1.5 ring-1 ring-line ${d === today ? "bg-brand/5 ring-brand" : "bg-white"}`}>
                <p className={`mb-1 font-semibold ${d === today ? "text-brand-600" : "text-slate-500"}`}>{Number(d.slice(8))}</p>
                {(batches ?? []).filter((b) => b.starts_on === d).map((b) => <a key={`s${b.id}`} href={batchLink(b.id)} className="mb-1 block truncate rounded bg-emerald-50 px-1 py-0.5 font-semibold text-emerald-800" title={`${b.courses?.title} · ${b.name} starts`}>Starts: {b.courses?.title} · {b.name}</a>)}
                {(batches ?? []).filter((b) => b.ends_on === d).map((b) => <a key={`e${b.id}`} href={batchLink(b.id)} className="mb-1 block truncate rounded bg-slate-100 px-1 py-0.5 text-slate-600" title={`${b.name} ends`}>Ends: {b.name}</a>)}
                {(sessions ?? []).filter((s) => istDay(s.starts_at) === d).map((s, j) => <a key={j} href={batchLink(s.batch_id)} className="mb-0.5 block truncate rounded bg-mist px-1 py-0.5 text-navy" title={`${s.batches?.courses?.title} · ${s.batches?.name}${s.title ? ` · ${s.title}` : ""}`}>{time(s.starts_at)} {s.batches?.courses?.title}</a>)}
              </div>
            ) : <div key={`x${i}`} />)}
          </div>
        </section>
        <section className="card h-fit"><h2 className="mb-3 font-bold text-navy">Upcoming batches: seats</h2>
          {fill.length ? <ul className="space-y-3 text-sm">{fill.map((b) => (
            <li key={b.id}><a href={batchLink(b.id)} className="font-semibold text-navy hover:underline">{b.courses?.title} · {b.name}</a>
              <p className="text-xs text-slate-500">starts in {daysTo(b.starts_on)} day{daysTo(b.starts_on) === 1 ? "" : "s"} ({dayLabel(b.starts_on)}){b.published ? "" : " · hidden"}</p>
              {b.seats ? <><div className="mt-1 h-2 rounded-full bg-mist"><div className={`h-2 rounded-full ${b.taken / b.seats >= 0.8 ? "bg-emerald-600" : b.taken / b.seats < 0.3 && daysTo(b.starts_on) < 14 ? "bg-red-500" : "bg-brand"}`} style={{ width: `${Math.min(100, (b.taken / b.seats) * 100)}%` }} /></div>
                <p className="text-xs text-slate-600">{b.taken}/{b.seats} seats filled{b.taken / b.seats < 0.3 && daysTo(b.starts_on) < 14 ? " · low: push marketing or merge" : ""}</p></> : <p className="text-xs text-slate-600">{b.taken} enrolled · no seat limit</p>}</li>
          ))}</ul> : <p className="muted text-sm">No upcoming batches.</p>}</section>
      </div>
    </>
  );
}
