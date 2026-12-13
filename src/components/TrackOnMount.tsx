"use client";
import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";

// Fires one analytics event when a (server-rendered) page shows, e.g. view_item. withPath adds the current path.
export default function TrackOnMount({ event, params = {}, withPath }: { event: string; params?: Record<string, unknown>; withPath?: boolean }) {
  const key = JSON.stringify(params);
  useEffect(() => { const t = setTimeout(() => trackEvent(event, { ...JSON.parse(key), ...(withPath ? { path: location.pathname } : {}) }), 800); return () => clearTimeout(t); }, [event, key, withPath]);
  return null;
}
