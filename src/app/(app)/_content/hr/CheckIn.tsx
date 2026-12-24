"use client";
import { useState } from "react";
import { checkIn } from "@/app/actions/hr";

type Pos = { lat: number; lng: number; accuracy: number };
const where = (): Promise<Pos> => new Promise((ok, fail) => {
  if (!navigator.geolocation) return fail(new Error("no geolocation"));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }), fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
});
const field = (f: HTMLFormElement, name: string) => f.elements.namedItem(name) as HTMLInputElement;

// Check in. When HR has set the office location, an office check-in first asks the browser where it is; the server checks the distance.
export default function CheckIn({ office }: { office: boolean }) {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  return (
    <form action={checkIn} className="mt-4 flex flex-wrap items-center gap-4" onSubmit={(e) => {
      const f = e.currentTarget;
      if (!office || field(f, "wfh").checked || field(f, "lat").value) return;
      e.preventDefault(); setBusy(true); setMsg("Finding where you are…");
      where().then((p) => { field(f, "lat").value = String(p.lat); field(f, "lng").value = String(p.lng); field(f, "accuracy").value = String(p.accuracy); setTimeout(() => f.requestSubmit()); },
        () => { setBusy(false); setMsg("Allow this site to use your location to check in at the office, or tick Working from home."); });
    }}>
      <input type="hidden" name="lat" /><input type="hidden" name="lng" /><input type="hidden" name="accuracy" />
      <button className="btn" disabled={busy}>Check in</button>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="wfh" /> Working from home</label>
      {office ? <p className="muted w-full text-xs" role="status">{msg || "Office check-ins share your location once, to check you're at the office."}</p> : null}
    </form>
  );
}

// HR settings: fill the office latitude and longitude from where this device is now
export function UseMyLocation() {
  const [msg, setMsg] = useState("");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-ghost !h-9 text-sm" onClick={(e) => {
        const f = e.currentTarget.form!;
        setMsg("Finding where you are…");
        where().then((p) => { field(f, "office_lat").value = p.lat.toFixed(6); field(f, "office_lng").value = p.lng.toFixed(6); setMsg(`Filled in (accurate to about ${p.accuracy} m). Save to keep it.`); },
          () => setMsg("Couldn't get the location. Allow it for this site, or type the numbers from Google Maps."));
      }}>Use where I am</button>
      <span className="muted text-xs" role="status">{msg}</span>
    </span>
  );
}
