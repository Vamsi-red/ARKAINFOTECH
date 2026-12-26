import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatAccess } from "@/lib/class-chat";

// The latest 200 messages of a class's chat. Names are first name + initial; the batch's trainer and staff are labelled.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await chatAccess(id);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = createAdminClient();
  const [{ data: rows }, { data: b }] = await Promise.all([
    db.from("class_messages").select("id, body, created_at, author_id, profiles(full_name, role)").eq("session_id", id).order("created_at", { ascending: false }).limit(200),
    db.from("batches").select("trainer_id").eq("id", a.batch).maybeSingle(),
  ]);
  const messages = (rows ?? []).reverse().map((m) => {
    const [first, ...rest] = (m.profiles?.full_name || "Student").trim().split(/\s+/);
    return { id: m.id, body: m.body, at: m.created_at, mine: m.author_id === a.me, name: `${first}${rest.length ? ` ${rest.at(-1)![0]}.` : ""}`,
      badge: m.author_id === b?.trainer_id ? "Trainer" : m.profiles?.role && m.profiles.role !== "student" ? "Arka team" : null };
  });
  return NextResponse.json({ on: a.on, mod: a.mod, messages }, { headers: { "Cache-Control": "no-store" } });
}
