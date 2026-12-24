import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { accountsSettings, refundedOn } from "@/lib/accounts";
import { getContent } from "@/lib/content";
import PrintButton, { BackButton } from "./PrintButton";

export const metadata: Metadata = { title: "Payment receipt", robots: { index: false } };
const METHOD: Record<string, string> = { upi: "UPI", cash: "Cash", bank: "Bank transfer", card: "Card", other: "Other" };
// GST state codes: the first two digits of a GSTIN
const STATES: Record<string, string> = { "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
  "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana",
  "37": "Andhra Pradesh", "38": "Ladakh" };

// Printable receipt. RLS lets students open only their own and admins any; Accounts can open any too.
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, profile } = await getSession();
  if (!user) redirect(`/login?next=/receipt/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = profile?.role === "accounts" ? createAdminClient() : await createClient();
  const { data: p } = await sb.from("payments").select("*, courses(title), batches(name, starts_on), profiles!payments_student_id_fkey(full_name, email, phone, address, city)").eq("id", id).maybeSingle();
  if (!p || (p.status !== "paid" && p.status !== "refunded") || !p.receipt_no) notFound();
  const [{ brand, contact }, acc, back] = await Promise.all([getContent(), accountsSettings(), refundedOn(p.id)]);
  const rupees = (n: number) => "₹" + (n / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const date = new Date(p.paid_at ?? p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const discount = p.list_amount && p.list_amount > p.amount ? p.list_amount - p.amount : 0;
  // /enrol payments: several courses + 18% GST on top (amount includes it)
  const extra = p.course_ids && p.course_ids.length > 1 ? (await sb.from("courses").select("id, title").in("id", p.course_ids)).data ?? [] : [];
  const titles = extra.length ? p.course_ids!.map((cid) => extra.find((c) => c.id === cid)?.title ?? "Course") : [p.courses?.title];
  // GST charged and we're registered: this is a tax invoice too. Split as CGST + SGST, place of supply = our state.
  // ponytail: no student state on file, so no IGST; add a state field to profiles if students outside our state need IGST invoices.
  const invoice = p.gst_amount > 0 && !!acc.gstin, state = STATES[acc.gstin.slice(0, 2)] ?? "";
  const cgst = Math.floor(p.gst_amount / 2), sgst = p.gst_amount - cgst;
  const billTo = [p.profiles?.address, p.profiles?.city].filter(Boolean).join(", ");
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 print:py-0">
      <div className="mb-4 flex justify-between print:hidden"><BackButton /><PrintButton /></div>
      <article className="card p-8 print:shadow-none print:ring-0">
        <header className="flex items-start justify-between border-b border-line pb-6">
          <div><img src="/assets/arka-logo.png" alt="ARKA" className="h-8 w-auto" /><p className="mt-2 text-sm font-semibold">{brand.legal_name}</p>
            <p className="text-xs text-slate-500">{contact.email} · {contact.phone} · {contact.location}</p>{acc.gstin ? <p className="text-xs font-semibold text-slate-600">GSTIN {acc.gstin}{state ? ` · ${state}` : ""}</p> : null}</div>
          <div className="text-right"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{invoice ? "Tax invoice & receipt" : "Payment receipt"}</p>
            <p className="text-lg font-bold text-navy">ARKA-{p.receipt_no}</p><p className="text-sm text-slate-500">{date}</p></div>
        </header>
        <section className="grid gap-6 py-6 sm:grid-cols-2 text-sm">
          <div><p className="label">{invoice ? "Billed to" : "Received from"}</p><p className="font-semibold">{p.profiles?.full_name}</p>{invoice && billTo ? <p>{billTo}</p> : null}<p>{p.profiles?.email}</p>{p.profiles?.phone ? <p>{p.profiles.phone}</p> : null}
            {invoice ? <p className="mt-2 text-slate-500">Place of supply: {state || "-"}</p> : null}</div>
          <div><p className="label">Payment</p><p>{p.provider === "manual" ? METHOD[p.method ?? "other"] ?? p.method : `Online (Razorpay${p.method ? ` · ${p.method}` : ""})`}</p>
            {p.reference || p.razorpay_payment_id ? <p className="break-all text-slate-500">Ref: {p.reference ?? p.razorpay_payment_id}</p> : null}</div>
        </section>
        <table className="table">
          <thead><tr><th>Description</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {p.gst_amount ? <>
              <tr><td>{titles.map((t) => <p key={t} className="font-semibold">{t}</p>)}{invoice && acc.sac ? <p className="text-xs text-slate-500">SAC {acc.sac} · taxable value</p> : null}{discount ? <p className="text-xs text-emerald-700">Includes a discount of {rupees(discount)}</p> : null}</td><td className="text-right">{rupees(p.amount - p.gst_amount)}</td></tr>
              {invoice ? <>
                <tr><td>CGST (9%)</td><td className="text-right">{rupees(cgst)}</td></tr>
                <tr><td>SGST (9%)</td><td className="text-right">{rupees(sgst)}</td></tr>
              </> : <tr><td>GST (18%){acc.sac ? <span className="text-xs text-slate-500"> · SAC {acc.sac}</span> : null}</td><td className="text-right">{rupees(p.gst_amount)}</td></tr>}
            </> : <>
              <tr><td><p className="font-semibold">{p.courses?.title}</p>{p.batches ? <p className="text-xs text-slate-500">{p.batches.name} · starts {p.batches.starts_on}</p> : null}</td><td className="text-right">{rupees(p.list_amount ?? p.amount)}</td></tr>
              {discount ? <tr><td>Discount</td><td className="text-right text-emerald-700">−{rupees(discount)}</td></tr> : null}
            </>}
            <tr><td className="font-bold">Total paid</td><td className="text-right text-lg font-bold text-navy">{rupees(p.amount)}</td></tr>
            {back.paid ? <tr><td>Refunded</td><td className="text-right">−{rupees(back.paid)}</td></tr> : null}
          </tbody>
        </table>
        {p.status === "refunded" ? <p className="mt-6 inline-block rounded-lg border-2 border-slate-500 px-3 py-1 text-sm font-bold uppercase tracking-widest text-slate-600">Refunded</p>
          : <p className="mt-6 inline-block rounded-lg border-2 border-emerald-600 px-3 py-1 text-sm font-bold uppercase tracking-widest text-emerald-700">Paid</p>}
        <p className="mt-6 text-xs text-slate-500">This is a computer-generated {invoice ? "tax invoice" : "receipt"} from {brand.legal_name} and needs no signature. For questions, contact {contact.email}.</p>
      </article>
    </div>
  );
}
