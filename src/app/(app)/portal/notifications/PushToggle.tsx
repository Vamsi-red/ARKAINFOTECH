"use client";
import { useEffect, useState } from "react";
import { removePush, savePush } from "@/app/actions/student";

const key = (b64: string) => { const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

// Phone / desktop notifications for this device. On iPhone it works once the site is added to the Home screen.
export default function PushToggle({ vapid }: { vapid: string }) {
  const [state, setState] = useState<"loading" | "off" | "on" | "blocked" | "none">("loading"), [busy, setBusy] = useState(false);
  useEffect(() => {
    const ok = !!vapid && "serviceWorker" in navigator && "PushManager" in window;
    (ok ? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }) : Promise.reject())
      .then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? "on" : Notification.permission === "denied" ? "blocked" : "off")).catch(() => setState("none"));
  }, [vapid]);
  async function toggle() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready, cur = await reg.pushManager.getSubscription();
      if (cur) { await removePush(cur.endpoint); await cur.unsubscribe(); setState("off"); return; }
      if ((await Notification.requestPermission()) !== "granted") { setState("blocked"); return; }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(vapid) });
      setState((await savePush(sub.toJSON())) ? "on" : "off");
    } catch { setState("off"); } finally { setBusy(false); }
  }
  if (state === "loading") return <span />;
  if (state === "none") return <p className="muted text-xs">{vapid ? "This browser can't show notifications. On iPhone, add this site to your Home screen first (Share → Add to Home Screen)." : ""}</p>;
  if (state === "blocked") return <p className="muted text-xs">Notifications are blocked for this site. Allow them in your browser&apos;s site settings to turn them on.</p>;
  return (
    <button type="button" onClick={toggle} disabled={busy} className={state === "on" ? "btn-ghost !py-2 text-sm" : "btn !py-2 text-sm"}>
      {busy ? "One moment…" : state === "on" ? "🔔 Notifications on this device: turn off" : "🔔 Get notifications on this device"}
    </button>
  );
}
