"use client";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { identifyUser, trackEvent, trackPageView } from "@/lib/analytics";

// GA4 + Microsoft Clarity, loaded once per page by each root layout ((site) and (app) are separate roots).
// Plus the site-wide listeners that track clicks, forms, scrolling, copying and errors. Event list: docs/TRACKING_PLAN.md.
const GA = process.env.NEXT_PUBLIC_GA_ID;
const CLARITY = process.env.NEXT_PUBLIC_CLARITY_ID;

/** @deprecated use trackEvent from "@/lib/analytics" */
export const track = trackEvent;

// Staff screens show students' personal data: never record or track them.
const STAFF = /^\/(admin|manager|counsellor|trainer)(\/|$)/;

// App Router navigations don't reload the page, so send page_view ourselves (GA's automatic one is off: send_page_view false).
function PageViews() {
  const path = usePathname(), qs = useSearchParams().toString();
  useEffect(() => { trackPageView(path + (qs ? `?${qs}` : "")); }, [path, qs]);
  return null;
}

const where = (el: Element) =>
  el.closest(".ask-box") ? "chat" : el.closest(".quick") ? "sticky_bar" : el.closest(".menu") ? "menu" : el.closest("header,.hdr") ? "header"
    : el.closest("footer,.foot-wrap") ? "footer" : el.closest(".hero") ? "hero" : el.closest("dialog,[role=dialog]") ? "popup" : "page";
const label = (el: Element) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
const SOCIAL: [RegExp, string][] = [[/linkedin\./, "linkedin"], [/instagram\./, "instagram"], [/facebook\.|fb\.com/, "facebook"], [/youtube\.|youtu\.be/, "youtube"], [/(twitter|x)\.com/, "x"]];
const formName = (f: HTMLFormElement) => f.dataset.formName || f.getAttribute("aria-label") || f.id || (f.getAttribute("action") ?? "").replace(/^\//, "") || "form";

function onClick(e: MouseEvent) {
  const t = e.target as Element | null;
  if (!t?.closest) return;
  // 1. Anything marked up with data-track="event" (+ data-track-* params, data-track-item = one GA item as JSON)
  const marked = t.closest<HTMLElement>("[data-track]");
  if (marked) {
    const p: Record<string, unknown> = { transport_type: "beacon" };
    for (const [k, v] of Object.entries(marked.dataset)) {
      if (k === "trackItem") { try { const it = JSON.parse(v!); p.items = [it]; p.value = it.price; p.currency = "INR"; } catch { /* ignore */ } }
      else if (k.startsWith("track") && k !== "track") p[k.slice(5).replace(/^./, (c) => c.toLowerCase()).replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())] = v;
    }
    p.location ??= where(marked);
    trackEvent(marked.dataset.track!, p);
    return;
  }
  // 2. Header widgets driven by SiteEffects
  const btn = t.closest("button");
  if (btn?.classList.contains("burger")) return trackEvent(btn.getAttribute("aria-expanded") === "true" ? "menu_close" : "menu_open");
  if (btn?.classList.contains("search-btn")) return trackEvent("search_open");
  if (btn?.closest(".ask-chips")) return; // counted by the chat itself
  // 3. Links
  const a = t.closest("a");
  if (!a) { if (btn && (btn.classList.contains("btn") || btn.closest(".hero,.cta"))) trackEvent("cta_click", { cta_text: label(btn), location: where(btn) }); return; }
  const href = a.getAttribute("href") ?? "", loc = where(a), b = { transport_type: "beacon", location: loc };
  if (href.includes("wa.me/")) return trackEvent("whatsapp_click", b);
  if (href.startsWith("tel:")) return trackEvent("phone_click", b);
  if (href.startsWith("mailto:")) return trackEvent("email_click", b);
  const social = SOCIAL.find(([re]) => re.test(href));
  if (social) return trackEvent("social_click", { ...b, platform: social[1] });
  let url: URL; try { url = new URL(href, location.href); } catch { return; }
  if (url.origin !== location.origin) return trackEvent("outbound_click", { ...b, url: url.href.slice(0, 100) });
  if (a.hasAttribute("download") || /\.pdf$|\/brochure|\/syllabus/i.test(url.pathname)) return trackEvent("file_download", { ...b, file_name: url.pathname.split("/").pop() });
  if (a.classList.contains("logo")) return trackEvent("logo_click", b);
  if (/^\/(admin|manager|counsellor|trainer)/.test(url.pathname) || /admin/.test(url.search)) return trackEvent("admin_click", b);
  if (a.closest(".results")) return trackEvent("search_result_click", { ...b, search_term: new URLSearchParams(location.search).get("s") ?? "", result_title: label(a) });
  if (loc === "sticky_bar") return trackEvent("course_nav_click", { ...b, course_category: label(a).replace(/\s*buy a course\s*/i, "") || "all", link_url: url.pathname });
  if (/^explore\s/i.test(label(a)) && !/courses?$/i.test(label(a))) return trackEvent("explore_course_click", { ...b, course_category: label(a).replace(/^explore\s+/i, "") });
  if (loc === "header" || loc === "menu" || loc === "footer") return trackEvent("nav_click", { ...b, link_text: label(a), link_url: url.pathname });
  const course = url.pathname.match(/^\/courses\/([a-z0-9-]+)$/);
  if (course) return trackEvent("select_item", { ...b, item_list_name: location.pathname, items: [{ item_id: course[1], item_name: label(a) }] });
  if (url.pathname.startsWith("/checkout/")) return trackEvent("add_to_cart", { ...b, currency: "INR", items: [{ item_id: url.pathname.split("/")[2] }] });
  if (a.classList.contains("btn") || a.classList.contains("more") || a.classList.contains("link")) trackEvent("cta_click", { ...b, cta_text: label(a), link_url: url.pathname });
}

function Listeners({ staff }: { staff: boolean }) {
  const path = usePathname();
  const started = useRef(new WeakSet<HTMLFormElement>());
  const depth = useRef(new Set<number>());

  // document-wide: clicks, forms, copy, errors (set up once)
  useEffect(() => {
    if (staff) return;
    const form = (e: Event) => (e.target as Element | null)?.closest?.("form") as HTMLFormElement | null;
    const skip = (f: HTMLFormElement | null) => !f || !!f.closest(".ask-box") || f.classList.contains("hsearch");
    const onFocus = (e: FocusEvent) => { const f = form(e); if (skip(f) || started.current.has(f!)) return; started.current.add(f!); trackEvent("form_start", { form_name: formName(f!) }); };
    const onSubmit = (e: SubmitEvent) => { const f = form(e); if (!skip(f)) trackEvent("form_submit", { form_name: formName(f!) }); };
    const onInvalid = (e: Event) => { const f = form(e); if (!skip(f)) trackEvent("form_error", { form_name: formName(f!), field: (e.target as HTMLInputElement).name || "field", error: "invalid" }); };
    const onCopy = () => trackEvent("copy_text", { location: where(document.getSelection()?.anchorNode?.parentElement ?? document.body) });
    const onError = (e: ErrorEvent) => trackEvent("js_error", { message: String(e.message).slice(0, 100), page: location.pathname });
    const onReject = (e: PromiseRejectionEvent) => trackEvent("js_error", { message: String(e.reason?.message ?? e.reason).slice(0, 100), page: location.pathname });
    document.addEventListener("click", onClick, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("copy", onCopy);
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onReject);
    return () => {
      document.removeEventListener("click", onClick, true); document.removeEventListener("focusin", onFocus); document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("invalid", onInvalid, true); document.removeEventListener("copy", onCopy);
      removeEventListener("error", onError); removeEventListener("unhandledrejection", onReject);
    };
  }, [staff]);

  // scroll depth: 25/50/75/90, once per threshold per page
  useEffect(() => {
    if (staff) return;
    depth.current = new Set();
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      if (max < 200) return;
      const pct = (scrollY / max) * 100;
      for (const t of [25, 50, 75, 90]) if (pct >= t && !depth.current.has(t)) { depth.current.add(t); trackEvent("scroll_depth", { percent: t, page: path }); }
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [staff, path]);
  return null;
}

export default function Analytics({ user }: { user?: { id: string; role: string } | null }) {
  const staff = STAFF.test(usePathname() ?? "");
  // Arrived here by in-app navigation (e.g. right after login) with trackers already running: reload once without them.
  useEffect(() => { if (staff && (window.gtag || window.clarity)) window.location.reload(); }, [staff]);
  useEffect(() => {
    if (staff || !user) return;
    const t = setTimeout(() => {
      identifyUser(user.id, user.role);
      const m = sessionStorage.getItem("pending_login"); // set on the sign-in form / Google button; now we know it worked
      if (m) { sessionStorage.removeItem("pending_login"); trackEvent("login", { method: m }); }
    }, 1500);
    return () => clearTimeout(t);
  }, [staff, user]);
  if (staff) return null;
  return (
    <>
      {GA ? (
        <>
          {/* ids must not be "gtag"/"clarity": element ids become window globals and would shadow the real functions */}
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;
gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
gtag('js',new Date());gtag('config','${GA}',{send_page_view:false${process.env.NODE_ENV !== "production" ? ",debug_mode:true" : ""}});
if(/[?&]debug_mode=1/.test(location.search))gtag('config','${GA}',{send_page_view:false,debug_mode:true});`}
          </Script>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA}`} strategy="afterInteractive" />
        </>
      ) : null}
      {CLARITY ? (
        <Script id="ms-clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){if(typeof c[a]!=="function"){c[a]=function(){(c[a].q=c[a].q||[]).push(arguments)}}t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${CLARITY}");`}
        </Script>
      ) : null}
      <Suspense fallback={null}><PageViews /></Suspense>
      <Listeners staff={staff} />
    </>
  );
}
