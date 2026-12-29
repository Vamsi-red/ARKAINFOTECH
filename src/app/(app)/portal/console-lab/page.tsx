import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import ConsoleLab from "@/components/app/ConsoleLab";

export const metadata: Metadata = { title: "Console lab" };

export default async function ConsoleLabPage() {
  await requireStudent("/portal/console-lab");
  return (
    <>
      <PageTitle title="Console lab" sub="Write and run Python, JavaScript and SQL right here, nothing to install. Your code isn't saved: copy anything you want to keep." />
      <ConsoleLab />
    </>
  );
}
