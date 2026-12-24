import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteTemplate, reorderTemplates, saveTemplate } from "@/app/actions/templates";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Sortable from "@/components/app/Sortable";
import { TEMPLATE_FIELDS } from "@/lib/templates";

export const metadata: Metadata = { title: "Message templates" };

export default async function Templates({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const { data } = await (await createClient()).from("message_templates").select("*").order("sort_order").order("created_at");
  const rows = data ?? [];
  return (
    <>
      <PageTitle title="Message templates" sub="Ready-made messages for leads and students. Pick one on a lead to send it on WhatsApp, as an SMS or as an email; on a student or a due instalment, WhatsApp opens with it filled in." />
      <Flash ok={sp.ok} error={sp.error} />
      <p className="card mb-6 text-sm">Placeholders you can use: {TEMPLATE_FIELDS.map((f) => <code key={f} className="mx-1 rounded bg-mist px-1.5 py-0.5">{`{${f}}`}</code>)}
        <span className="muted mt-2 block">{"{name}"} is the first name, {"{fee}"} the course fee, {"{batch}"} the next batch date, {"{link}"} the course page. {"{due_amount}"} and {"{due_date}"} work for instalment reminders.</span></p>
      {rows.length > 1 ? (
        <form action={reorderTemplates} className="card mb-6">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-bold text-navy">Order in the menu</h2><button className="btn">Save order</button></div>
          <Sortable name="ids" compact items={rows.map((t) => ({ key: t.id, node: <p className="text-sm font-semibold text-navy">{t.name}</p> }))} />
        </form>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {[...rows, null].map((t) => (
          <div key={t?.id ?? "new"} className="card">
            <form action={saveTemplate} className="space-y-3">
              {t ? <input type="hidden" name="id" value={t.id} /> : <p className="font-semibold text-navy">Add a template</p>}
              <label className="block"><span className="label">Name</span><input className="input" name="name" defaultValue={t?.name} maxLength={80} required placeholder="e.g. Demo class invite" /></label>
              <label className="block"><span className="label">Email subject (optional)</span><input className="input" name="subject" defaultValue={t?.subject ?? ""} maxLength={150} placeholder={t?.name ?? "Used when it's sent as an email; empty = the name"} /></label>
              <label className="block"><span className="label">Message</span><textarea className="input min-h-28 text-sm" name="body" defaultValue={t?.body} maxLength={1000} required placeholder="Hi {name}, ..." /></label>
              <button className="btn">{t ? "Save" : "Add template"}</button>
            </form>
            {t ? <form action={deleteTemplate} className="mt-2"><input type="hidden" name="id" value={t.id} /><Confirm message={`Delete the “${t.name}” template?`} className="text-sm text-red-600 underline">Delete</Confirm></form> : null}
          </div>
        ))}
      </div>
    </>
  );
}
