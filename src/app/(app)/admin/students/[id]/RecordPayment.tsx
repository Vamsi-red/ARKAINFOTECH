"use client";
import { useState } from "react";
import { recordPayment } from "@/app/actions/payments-admin";

type C = { id: string; title: string; fee: number; batches: { id: string; name: string; starts_on: string }[] };
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Record a UPI / cash / bank payment taken outside Razorpay. Amount defaults to the course fee.
export default function RecordPayment({ studentId, courses }: { studentId: string; courses: C[] }) {
  const [course, setCourse] = useState<C | null>(null);
  const [amount, setAmount] = useState("");
  return (
    <form action={recordPayment} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="student_id" value={studentId} />
      <p className="font-bold text-navy sm:col-span-2 lg:col-span-4">Record a payment (UPI, cash, bank transfer)</p>
      <label className="block lg:col-span-2"><span className="label">Course</span>
        <select className="input" name="course_id" required defaultValue="" onChange={(e) => { const c = courses.find((x) => x.id === e.target.value) ?? null; setCourse(c); if (c) setAmount(String(c.fee)); }}>
          <option value="" disabled>Choose…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="block"><span className="label">Amount received (₹)</span><input className="input" name="amount" type="number" min={1} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="block"><span className="label">Method</span><select className="input" name="method" defaultValue="upi">
        <option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></label>
      <label className="block"><span className="label">UTR / reference</span><input className="input" name="reference" maxLength={120} placeholder="e.g. UPI ref 4123…" /></label>
      <label className="block"><span className="label">Paid on</span><input className="input" name="paid_on" type="date" required defaultValue={today()} /></label>
      <label className="block lg:col-span-2"><span className="label">Batch (optional)</span><select className="input" name="batch_id" defaultValue="">
        <option value="">No batch</option>{(course?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} ({b.starts_on})</option>)}</select></label>
      <label className="block sm:col-span-2 lg:col-span-3"><span className="label">Note (optional)</span><input className="input" name="notes" maxLength={500} placeholder="e.g. Paid via WhatsApp, 50% now, rest before batch" /></label>
      <label className="flex items-center gap-2 self-end pb-2.5 text-sm"><input type="checkbox" name="enrol" defaultChecked /> Enrol in this course</label>
      <div className="sm:col-span-2 lg:col-span-4"><button className="btn">Record payment &amp; create receipt</button></div>
    </form>
  );
}
