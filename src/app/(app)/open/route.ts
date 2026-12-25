import { NextResponse, type NextRequest } from "next/server";
import { getSession, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { againUrl, logView, signedInRecently } from "@/lib/sensitive";

const BUCKETS = { "staff-files": { top: "staff", kind: "staff_document" }, "student-files": { top: "students", kind: "student_document" } } as const;

// Staff and student documents (IDs, certificates, letters) open through here, not through links made when the page loads.
// Storage rules decide who may (the person; HR for staff; admins for students). Someone else's documents need a sign-in
// from the last hour and are recorded; then a link that works for one minute.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, b = sp.get("b") ?? "", path = sp.get("p") ?? "", back = safeNext(sp.get("back"), "/");
  const { user } = await getSession();
  if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(back)}`, req.url));
  const cfg = BUCKETS[b as keyof typeof BUCKETS], parts = path.split("/");
  if (!cfg || parts.length < 3 || parts[0] !== cfg.top || !/^[0-9a-f-]{36}$/.test(parts[1]) || path.includes("..")) return new NextResponse("Not found", { status: 404 });
  const subject = parts[1], own = subject === user.id;
  const { data } = await (await createClient()).storage.from(b).createSignedUrl(path, 60); // made as them, so storage rules apply
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });
  if (!own && !(await signedInRecently())) return NextResponse.redirect(new URL(againUrl(back), req.url));
  if (!own) await logView(cfg.kind, subject, parts.at(-1)!.replace(/^\d+-/, ""));
  return NextResponse.redirect(data.signedUrl);
}
