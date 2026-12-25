import { againUrl, FRESH_MINUTES } from "@/lib/sensitive-core";

// In place of someone else's salary or ID documents when the viewer's last sign-in is over an hour old.
export default function Locked({ what, next }: { what: string; next: string }) {
  return (
    <div className="mt-3 rounded-lg bg-mist p-4 text-sm">
      <p className="font-semibold text-navy">Confirm it&apos;s you to see {what}</p>
      <p className="muted mt-1">Salaries, ID documents and bank details need a sign-in from the last {FRESH_MINUTES} minutes. Each time someone opens them it&apos;s recorded.</p>
      <a className="btn mt-3" href={againUrl(next)}>Sign in again</a>
    </div>
  );
}
