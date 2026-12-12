import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validBrochureToken } from "@/lib/brochure-link";

// Saves the brochure as a file ("Course-Name-Brochure.pdf") instead of opening the storage address.
// Redirects to storage with ?download= so big PDFs don't pass through Vercel (4.5 MB response limit).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = new URL("/", req.url);
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.redirect(site);
  const { data: c } = await createAdminClient().from("courses").select("slug, title, syllabus_pdf_url, published").eq("id", id).maybeSingle();
  if (!c?.published) return NextResponse.redirect(site);
  // expired or missing token: back to the course page, where the form gives a fresh link
  if (!validBrochureToken(id, req.nextUrl.searchParams.get("t") ?? "")) return NextResponse.redirect(new URL(`/courses/${c.slug}?brochure=expired#syllabus`, req.url));
  if (!c.syllabus_pdf_url) return NextResponse.redirect(new URL(`/courses/${c.slug}/syllabus`, req.url));
  const name = `${c.title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}-Brochure.pdf`;
  const file = new URL(c.syllabus_pdf_url);
  file.searchParams.set("download", name);
  return NextResponse.redirect(file, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
