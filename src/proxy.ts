import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { canOpen } from "@/lib/menus";

// Refreshes the Supabase session cookie on every request and keeps signed-out
// visitors out of the student portal, admin and checkout. Role checks happen in the layouts.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();

  const p = request.nextUrl.pathname;
  // Form submissions (server actions) are left to the action's own sign-in check: redirecting them here returns
  // the login page as HTML, which the app can't read ("An unexpected response was received from the server").
  const isAction = request.method === "POST" && request.headers.has("next-action");
  if (!user && !isAction && /^\/(portal|admin|manager|counsellor|sales|trainer|hr|accounts|checkout|receipt)(\/|$)/.test(p) /* whole segment: /trainers is the public page */) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(p + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  // Someone an admin narrowed to some pages (Team → What they see): any other page of that portal goes to its home.
  // The refreshed session cookies go along, or a rotated sign-in token would be lost.
  if (user && !isAction && !canOpen(p, user.app_metadata?.sections)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${p.split("/")[1]}`;
    url.search = "";
    const to = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => to.cookies.set(c));
    return to;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon|assets/|api/razorpay/webhook|api/cron|sitemap.xml|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico|css|js)$).*)"],
};
