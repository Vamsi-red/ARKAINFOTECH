import type { Metadata } from "next";
import EmailSettings from "@/app/(app)/_content/EmailSettings";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import { addDocument, deleteDocument, setTheme } from "@/app/actions/student";
import { cookies } from "next/headers";
import { DOC_KINDS } from "@/lib/support";
import ProfileForm from "./ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ next?: string; ok?: string; error?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent(), searchParams]);
  const next = sp.next;
  const sb = await createClient();
  const { data: optOut } = await createAdminClient().from("email_optouts").select("email").eq("email", (profile.email ?? "").toLowerCase()).maybeSingle(); // server-only table
  const { data: docs } = await sb.from("student_documents").select("id, kind, file_path, verified_at, created_at").eq("student_id", profile.id).order("created_at", { ascending: false });
  // private files: short-lived links, storage RLS checks the folder is theirs
  const signed = docs?.length ? (await sb.storage.from("student-files").createSignedUrls(docs.map((d) => d.file_path), 3600)).data ?? [] : [];
  const theme = (await cookies()).get("theme")?.value ?? "light";
  const { date_of_birth, city, state_code, address, qualification, specialization, college, graduation_year, linkedin_url } = profile;
  return (
    <>
      <PageTitle title="Profile" sub="Keep your details up to date so our team can reach you and help with placements." />
      <Flash ok={sp.ok} error={sp.error} />
      {next?.startsWith("/checkout/") ? <p className="mb-4 rounded-lg bg-sky-50 px-4 py-3 text-sm text-navy">Add your phone / WhatsApp number, then we&apos;ll take you straight to payment.</p> : null}
      <ProfileForm name={profile.full_name} phone={profile.phone ?? ""} email={profile.email ?? ""} next={next?.startsWith("/checkout/") ? next : ""}
        more={{ date_of_birth, city, state_code, address, qualification, specialization, college, graduation_year, linkedin_url }} />

      <div className="mt-6 max-w-4xl"><EmailSettings p={profile} back="/portal/profile" offers={!optOut} /></div>

      <form id="appearance" action={setTheme} className="card mt-6 max-w-4xl scroll-mt-6"><h2 className="font-bold text-navy">Appearance</h2>
        <p className="muted">Dark mode is easier on the eyes at night. It applies to the student portal on this device.</p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">{([["light", "Light"], ["dark", "Dark"], ["auto", "Same as my device"]] as const).map(([v, l]) => (
          <label key={v} className="flex items-center gap-2"><input type="radio" name="theme" value={v} defaultChecked={theme === v} />{l}</label>))}
          <button className="btn-ghost !py-1.5 text-sm">Save</button></div></form>

      <section id="documents" className="card mt-6 max-w-4xl scroll-mt-6">
        <h2 className="font-bold text-navy">Documents</h2>
        <p className="muted">ID proof, marksheets, degree and resume. Only you and the Arka team can see them.</p>
        {docs?.length ? <ul className="mt-3 divide-y divide-line">{docs.map((d) => { const url = signed.find((s) => s.path === d.file_path)?.signedUrl; return (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span><b className="text-navy">{DOC_KINDS[d.kind as keyof typeof DOC_KINDS] ?? d.kind}</b> <span className="text-slate-500">· {d.file_path.split("/").pop()?.replace(/^\d+-/, "")} · {when(d.created_at)}</span></span>
            <span className="flex items-center gap-3">
              {d.verified_at ? <span className="pill bg-emerald-50 text-emerald-700">Verified</span> : <span className="pill bg-mist text-slate-600">Not checked yet</span>}
              {url ? <a className="font-semibold text-brand-600 underline" href={url} target="_blank" rel="noopener">View</a> : null}
              {!d.verified_at ? <form action={deleteDocument}><input type="hidden" name="id" value={d.id} /><Confirm message="Remove this document?" className="text-red-600 underline">Remove</Confirm></form> : null}
            </span></li>); })}</ul> : null}
        <form action={addDocument} className="mt-4 grid items-end gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto]">
          <Uploader bucket="student-files" folder={`students/${profile.id}`} name="file_path" accept="image/*,application/pdf" label="File (PDF or photo, up to 10 MB)" />
          <label className="block"><span className="label">What is it?</span>
            <select className="input" name="kind" required defaultValue=""><option value="" disabled>Choose…</option>{Object.entries(DOC_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="btn">Add document</button>
        </form>
      </section>

      <section className="card mt-6 flex max-w-4xl flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-navy">Password</h2><p className="muted">Got a temporary password by email? Set your own here.</p></div>
        <a className="btn-ghost" href="/reset-password">Change password</a></section>
    </>
  );
}
