"use client";
import { useState } from "react";
import { recordPayment } from "@/app/actions/payments-admin";
import { dayLabel } from "@/lib/periods";

type C = { id: string; title: string; fee: number; batches: { id: string; name: string; starts_on: string }[] };
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Record a UPI / cash / bank payment taken outside Razorpay. Amount defaults to the course fee.
type Due = { id: string; course_id: string; amount: number; due_on: string };

export default function RecordPayment({ studentId, courses, dues = [] }: { studentId: string; courses: C[]; dues?: Due[] }) {
  const [course, setCourse] = useState<C | null>(null);
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const pickCourse = (id: string) => { const c = courses.find((x) => x.id === id) ?? null; setCourse(c); setDue(""); if (c) setAmount(String(c.fee)); };
  const pickDue = (id: string) => { setDue(id); const d = dues.find((x) => x.id === id); if (d) { setCourse(courses.find((x) => x.id === d.course_id) ?? null); setAmount(String(d.amount / 100)); } };
  const title = (cid: string) => courses.find((c) => c.id === cid)?.title ?? "";
  return (
    <form action={recordPayment} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="student_id" value={studentId} />
      <p className="font-bold text-navy sm:col-span-2 lg:col-span-4">Record a payment (UPI, cash, bank transfer)</p>
      {dues.length ? <label className="block sm:col-span-2 lg:col-span-4"><span className="label">Paying an instalment? (marks it paid)</span>
        <select className="input" name="instalment_id" value={due} onChange={(e) => pickDue(e.target.value)}>
          <option value="">No, a separate payment</option>
          {dues.map((d) => <option key={d.id} value={d.id}>{title(d.course_id)} · ₹{(d.amount / 100).toLocaleString("en-IN")} due {dayLabel(d.due_on)}</option>)}</select></label> : null}
      <label className="block lg:col-span-2"><span className="label">Course</span>
        <select className="input" name="course_id" required value={course?.id ?? ""} onChange={(e) => pickCourse(e.target.value)}>
          <option value="" disabled>Choose…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="block"><span className="label">Amount received (₹)</span><input className="input" name="amount" type="number" min={1} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="block"><span className="label">Method</span><select className="input" name="method" defaultValue="upi">
        <option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></label>
      <label className="block"><span className="label">UTR / reference</span><input className="input" name="reference" maxLength={120} placeholder="e.g. UPI ref 4123…" /></label>
      <label className="block"><span className="label">Paid on</span><input className="input" name="paid_on" type="date" required defaultValue={today()} /></label>
      <label className="block lg:col-span-2"><span className="label">Batch (optional)</span><select className="input" name="batch_id" defaultValue="">
        <option value="">No batch</option>{(course?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} ({dayLabel(b.starts_on)})</option>)}</select></label>
      <label className="block"><span className="label">Referral / coupon code (optional)</span><input className="input" name="code" maxLength={30} placeholder="e.g. RAVI4821" /></label>
      <label className="block sm:col-span-2 lg:col-span-2"><span className="label">Note (optional)</span><input className="input" name="notes" maxLength={500} placeholder="e.g. Paid via WhatsApp, 50% now, rest before batch" /></label>
      <label className="flex items-center gap-2 self-end pb-2.5 text-sm"><input type="checkbox" name="enrol" defaultChecked /> Enrol in this course</label>
      <div className="sm:col-span-2 lg:col-span-4"><button className="btn">Record payment &amp; create receipt</button></div>
    </form>
  );
}
