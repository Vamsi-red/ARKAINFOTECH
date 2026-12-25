import { createClient } from "@/lib/supabase/server";
import { addStaffDocument, removeStaffDocument, verifyStaffDocument } from "@/app/actions/hr";
import { HR_ONLY_DOCS, STAFF_DOC_KINDS, type StaffDocKind } from "@/lib/org";
import { when } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import Locked from "@/components/app/Locked";
import { openUrl, signedInRecently } from "@/lib/sensitive";

// An employee's private documents: on their HR page (isHr: add letters, verify, remove any) and on their own My HR
// (add their resume, ID, certificates and photo; take back their own until HR verifies them). Files open through short-lived links.
export default async function StaffDocs({ userId, me, isHr, back, flash }: { userId: string; me: string; isHr: boolean; back: string; flash?: React.ReactNode }) {
  const sb = await createClient();
  const { data: docs } = await sb.from("staff_documents").select("id, kind, file_path, note, added_by, verified_at, created_at").eq("user_id", userId).order("created_at", { ascending: false });
  const photos = (docs ?? []).filter((d) => d.kind === "photo").map((d) => d.file_path); // thumbnails only; every other file opens through /open
  const signed = photos.length ? (await sb.storage.from("staff-files").createSignedUrls(photos, 3600)).data ?? [] : [];
  const kinds = Object.entries(STAFF_DOC_KINDS).filter(([k]) => isHr || !HR_ONLY_DOCS.includes(k as StaffDocKind));
  const own = userId === me, locked = !own && !(await signedInRecently());
  const hidden = <><input type="hidden" name="back" value={back} /></>;
  return (
    <section id="documents" className="card mt-6 max-w-3xl scroll-mt-6">
      <h2 className="font-bold text-navy">{own ? "My documents" : "Documents"}</h2>
      {flash ? <div className="mt-3">{flash}</div> : null}
      <p className="muted text-sm">{own ? "Resume, ID proof, certificates and a photo. HR adds your offer, appointment and experience letters here. Only you and HR can see them."
        : "Their resume, ID proof, certificates and photo, plus the letters HR gives them. Only they and HR can see these."}</p>
      {locked && docs?.length ? <Locked what="their documents" next={`${back}#documents`} /> : null}
      {docs?.length ? <ul className="mt-3 divide-y divide-line">{docs.map((d) => {
        const url = signed.find((s) => s.path === d.file_path)?.signedUrl, mine = own && d.added_by === me && !d.verified_at;
        return (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span className="flex min-w-0 items-center gap-3">
              {d.kind === "photo" && url ? <img src={url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-line" /> : null}
              <span className="min-w-0"><b className="text-navy">{STAFF_DOC_KINDS[d.kind as StaffDocKind] ?? d.kind}</b>
                <span className="text-slate-500"> · {d.note || d.file_path.split("/").pop()?.replace(/^\d+-/, "")} · {when(d.created_at)}</span></span>
            </span>
            <span className="flex items-center gap-3">
              {d.verified_at ? <span className="pill bg-emerald-50 text-emerald-700">Verified</span> : <span className="pill bg-mist text-slate-600">Not checked yet</span>}
              {locked ? null : <a className="font-semibold text-brand-600 underline" href={openUrl("staff-files", d.file_path, `${back}#documents`)} target="_blank" rel="noopener">View</a>}
              {isHr ? <form action={verifyStaffDocument}>{hidden}<input type="hidden" name="id" value={d.id} /><input type="hidden" name="verified" value={d.verified_at ? "0" : "1"} />
                <button className="text-slate-600 underline">{d.verified_at ? "Unverify" : "Verify"}</button></form> : null}
              {isHr || mine ? <form action={removeStaffDocument}>{hidden}<input type="hidden" name="id" value={d.id} /><Confirm message="Remove this document?" className="text-red-600 underline">Remove</Confirm></form> : null}
            </span>
          </li>
        );
      })}</ul> : <p className="muted mt-3 text-sm">No documents yet.</p>}
      <form action={addStaffDocument} className="mt-4 grid items-end gap-3 border-t border-line pt-4 sm:grid-cols-2">{hidden}
        <input type="hidden" name="user_id" value={userId} />
        <Uploader bucket="staff-files" folder={`staff/${userId}`} name="file_path" accept="image/*,application/pdf" label="File (PDF or photo, up to 10 MB)" />
        <label className="block"><span className="label">What is it?</span>
          <select className="input" name="kind" required defaultValue=""><option value="" disabled>Choose…</option>{kinds.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="block"><span className="label">Note (optional)</span><input className="input" name="note" maxLength={120} placeholder="e.g. B.Tech degree" /></label>
        <button className="btn sm:w-fit">Add document</button>
      </form>
    </section>
  );
}
