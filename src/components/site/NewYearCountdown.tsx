"use client";
import { useEffect, useState } from "react";

// Top bar, New Year only (NewYear.tsx decides the dates): flip-clock cards counting down to midnight on 1 Jan 2027 in
// India, then "Happy New Year 2027". A card flips when its digit changes (a new key restarts its animation). The cards
// are hidden from screen readers so the time isn't read out every second.
const AT = Date.parse("2027-01-01T00:00:00+05:30");
const Cards = ({ s }: { s: string }) => <>{[...s].map((d, i) => <span key={i} className="ny-t"><b key={d} suppressHydrationWarning>{d}</b></span>)}</>;

export default function NewYearCountdown() {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.floor((AT - now) / 1000);
  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (left <= 0) return <span className="ny-chip">Happy New Year <span className="ny-cards" aria-hidden="true"><Cards s="2027" /></span><span className="slide-label">2027</span></span>;
  const units: [string, number][] = [["d", Math.floor(left / 86400)], ["h", Math.floor(left / 3600) % 24], ["m", Math.floor(left / 60) % 60], ["s", left % 60]];
  return (
    <span className="ny-chip">
      New Year in
      <span className="ny-cards" aria-hidden="true">{units.map(([u, n]) => <span key={u} className="ny-u"><Cards s={String(n).padStart(2, "0")} /><i>{u}</i></span>)}</span>
      <span className="slide-label">: countdown to 1 January 2027</span>
    </span>
  );
}
