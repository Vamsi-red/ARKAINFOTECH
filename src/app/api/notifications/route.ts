import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Unread count for the bell (RLS: only the signed-in person's own).
export async function GET() {
  const { count } = await (await createClient()).from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return NextResponse.json({ unread: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
