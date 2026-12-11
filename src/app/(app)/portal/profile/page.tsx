import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import ProfileForm from "./ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile() {
  const { profile } = await requireStudent();
  return (
    <>
      <PageTitle title="Profile" sub="Keep your contact details up to date so our team can reach you." />
      <ProfileForm name={profile.full_name} phone={profile.phone ?? ""} email={profile.email ?? ""} />
    </>
  );
}
