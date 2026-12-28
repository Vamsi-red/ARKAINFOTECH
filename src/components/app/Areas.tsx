import { peekSession, homeFor } from "@/lib/auth";
import { EXTRA_ROLES, areasOf, isExtraRole } from "@/lib/roles";

const NAME: Record<string, string> = { admin: "Admin", counsellor: "Sales" };

// "Your areas": for people with extra areas (Admin → Team → Access), a switch between their main portal and the others.
export default async function Areas() {
  const { profile } = await peekSession();
  const list = profile ? areasOf(profile) : [];
  if (list.length < 2) return null;
  return (
    <nav aria-label="Your areas" className="areas flex flex-wrap items-center gap-1.5 px-4 pt-3 text-xs">
      <span className="font-semibold text-slate-500">Your areas</span>
      {list.map((r) => <a key={r} href={homeFor(r)} className="rounded-full px-2.5 py-1 font-semibold text-navy ring-1 ring-line hover:bg-mist">{isExtraRole(r) ? EXTRA_ROLES[r].name : NAME[r] ?? r}</a>)}
    </nav>
  );
}
