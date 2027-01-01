import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { LESSON_KEY, accessOpen, reached } from "@/lib/lms-core";

// The lesson player reports here when a lesson opens (open), every minute while it's on screen and when the page goes
// to the back or is left (sent with keepalive, so it arrives even as the page unloads). Time counts from the last report,
// at most a minute, so a tab left in the background adds nothing.
// ponytail: two lessons open in two tabs both count; fine for a personal "time learning" figure.
export async function POST(req: NextRequest) {
  const { user } = await getSession();
  const b = await req.json().catch(() => null) as { course?: string; lesson?: string; position?: number; furthest?: number; open?: boolean } | null;
  const course = String(b?.course ?? ""), lesson = String(b?.lesson ?? "");
  if (!user || !/^[0-9a-f-]{36}$/.test(course) || !LESSON_KEY.test(lesson)) return new NextResponse(null, { status: 204 });
  const db = createAdminClient();
  const [{ data: e }, { data: cur }] = await Promise.all([
    db.from("enrolments").select("access_until").eq("course_id", course).eq("student_id", user.id).eq("status", "active").maybeSingle(),
    db.from("lesson_progress").select("seconds, at, furthest").eq("student_id", user.id).eq("lesson", lesson).maybeSingle(),
  ]);
  if (!e || !accessOpen(e.access_until, todayIST())) return new NextResponse(null, { status: 204 });
  const now = Date.now(), add = b?.open || !cur ? 0 : Math.max(0, Math.min(60, Math.round((now - Date.parse(cur.at)) / 1000)));
  const pos = Number.isFinite(b?.position) ? Math.max(0, Math.min(86400, Math.floor(b!.position!))) : 0;
  const furthest = b?.open ? cur?.furthest ?? 0 : reached(cur, b?.furthest ?? 0, now); // how far they've really watched (no skipping ahead)
  await db.from("lesson_progress").upsert({ student_id: user.id, course_id: course, lesson, position: pos, furthest, seconds: (cur?.seconds ?? 0) + add, at: new Date(now).toISOString() }, { onConflict: "student_id,lesson" });
  if (add) {
    const day = todayIST();
    const { data: d } = await db.from("learning_days").select("seconds").eq("student_id", user.id).eq("day", day).maybeSingle();
    await db.from("learning_days").upsert({ student_id: user.id, day, seconds: Math.min(86400, (d?.seconds ?? 0) + add) }, { onConflict: "student_id,day" });
  }
  return new NextResponse(null, { status: 204 });
}
