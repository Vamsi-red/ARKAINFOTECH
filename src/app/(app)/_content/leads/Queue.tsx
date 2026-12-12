import type { Metadata } from "next";
import { requireLeads, type LeadsBase } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { messageContext } from "@/lib/messaging";
import { PageTitle } from "@/components/app/ui";
import QueueRow from "./QueueRow";

export const metadata: Metadata = { title: "WhatsApp queue" };

// WhatsApp can't be bulk-sent without the paid API, so this makes "one by one" fast: tap, send, next.
export default async function Queue({ searchParams, base }: { searchParams: Promise<{ ids?: string; t?: string }>; base: LeadsBase }) {
  await requireLeads(base);
  const sp = await searchParams;
  const ids = (sp.ids ?? "").split(",").filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 200);
  const sb = await createClient();
  const [{ data: leads }, { templates, vars }] = await Promise.all([
    ids.length ? sb.from("enquiries").select("id, name, phone, status, course_id, course_label, courses(title)").in("id", ids) : Promise.resolve({ data: [] }),
    messageContext(),
  ]);
  const preferred = templates.find((t) => t.id === sp.t)?.name;
  return (
    <>
      <PageTitle title="WhatsApp one by one" sub={<><a className="underline" href={`${base}/enquiries?view=list`}>← Back to leads</a> · Tap WhatsApp, press send, come back for the next. New leads are marked contacted when you open their chat.</>} />
      <ol className="space-y-3">{(leads ?? []).map((l) => (
        <QueueRow key={l.id} base={base} id={l.id} name={l.name} phone={l.phone} status={l.status} course={l.courses?.title ?? l.course_label ?? ""}
          templates={templates} preferred={preferred} vars={vars({ name: l.name, courseId: l.course_id, courseLabel: l.course_label })} />
      ))}</ol>
      {!leads?.length ? <p className="muted card text-center">No leads selected.</p> : null}
    </>
  );
}
