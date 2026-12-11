import "server-only";
import { cookies } from "next/headers";
import { channelFor } from "./channel";

export type Attribution = { channel: string; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; referrer: string | null; landing_page: string | null };

const clip = (v: unknown, n = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
export async function getAttribution(): Promise<Attribution> {
  let raw: { s?: string; m?: string; c?: string; r?: string; l?: string } | null = null;
  try { const v = (await cookies()).get("arka_src")?.value; if (v) raw = JSON.parse(decodeURIComponent(v)); } catch { raw = null; }
  return { channel: channelFor(raw), utm_source: clip(raw?.s), utm_medium: clip(raw?.m), utm_campaign: clip(raw?.c), referrer: clip(raw?.r), landing_page: clip(raw?.l, 200) };
}
