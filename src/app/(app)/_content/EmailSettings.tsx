import { saveEmailSettings } from "@/app/actions/work";
import { has } from "@/lib/roles";

type P = { role: string; extra_roles?: string[]; email_alerts: boolean; daily_email: boolean; class_reminders: boolean };
const Row = ({ name, on, title, sub }: { name: string; on: boolean; title: string; sub: string }) => (
  <label className="flex items-start gap-3 py-2.5"><input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4" />
    <span><span className="font-semibold text-navy">{title}</span><span className="muted block text-sm">{sub}</span></span></label>
);

// Which emails this person gets. Bells (and account emails like receipts, payslips and fee reminders) always arrive.
export default function EmailSettings({ p, back, offers }: { p: P; back: string; offers?: boolean }) {
  const student = p.role === "student";
  return (
    <form id="email-settings" action={saveEmailSettings} className="card scroll-mt-6"><input type="hidden" name="back" value={back} />
      <h2 className="font-bold text-navy">Email settings</h2>
      <p className="muted text-sm">{student ? "Receipts, fee reminders and account emails always come." : "Notifications always show here; these choose which also come by email. Payslips and account emails always come."}</p>
      <div className="mt-2 divide-y divide-line">
        <Row name="email_alerts" on={p.email_alerts} title={student ? "Updates from your trainer and batch" : "Email alerts"} sub={student ? "Announcements, answers to your questions and class changes" : "Approvals, requests, tasks given to you and other alerts"} />
        {student ? null : <Row name="daily_email" on={p.daily_email} title="Morning summary" sub="Your day (overdue tasks, meetings) and, for sales, leads to call" />}
        {student || has(p, "trainer") ? <Row name="class_reminders" on={p.class_reminders} title="Class reminders" sub="An email on the morning of each class" /> : <input type="hidden" name="class_reminders" value={p.class_reminders ? "on" : ""} />}
        {student ? <Row name="offers" on={!!offers} title="Offers and news" sub="New courses, batches and offers (a few a month at most)" /> : null}
      </div>
      <button className="btn mt-3">Save</button>
    </form>
  );
}
