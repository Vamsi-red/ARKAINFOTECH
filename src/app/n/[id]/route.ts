import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSession, homeFor, safeNext } from "@/lib/auth";

// Opening a notification: mark it read (RLS: only your own), then go to its page.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, profile } = await getSession();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/n/${encodeURIComponent(id)}`, req.url));
  const inbox = profile?.role === "student" ? "/portal/notifications" : `${homeFor(profile?.role)}/work?tab=alerts`;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.redirect(new URL(inbox, req.url));
  const sb = await createClient();
  const { data } = await sb.from("notifications").select("url, read_at").eq("id", id).maybeSingle();
  if (data && !data.read_at) await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  return NextResponse.redirect(new URL(safeNext(data?.url, inbox), req.url));
}
