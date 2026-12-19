import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import ProfileForm from "./ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ profile }, { next }] = await Promise.all([requireStudent(), searchParams]);
  return (
    <>
      <PageTitle title="Profile" sub="Keep your contact details up to date so our team can reach you." />
      {next?.startsWith("/checkout/") ? <p className="mb-4 rounded-lg bg-sky-50 px-4 py-3 text-sm text-navy">Add your phone / WhatsApp number, then we&apos;ll take you straight to payment.</p> : null}
      <ProfileForm name={profile.full_name} phone={profile.phone ?? ""} email={profile.email ?? ""} next={next?.startsWith("/checkout/") ? next : ""} />
      <section className="card mt-6 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-navy">Password</h2><p className="muted">Got a temporary password by email? Set your own here.</p></div>
        <a className="btn-ghost" href="/reset-password">Change password</a></section>
    </>
  );
}
