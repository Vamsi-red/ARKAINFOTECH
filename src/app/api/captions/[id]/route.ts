import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// A lesson's subtitles for the player's <track>. RLS: only people who can read the lesson itself.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = /^[0-9a-f-]{36}$/.test(id) ? await (await createClient()).from("lesson_captions").select("vtt").eq("resource_id", id).maybeSingle() : { data: null };
  if (!data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(data.vtt, { headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}
