// One place for every GA4 + Microsoft Clarity call. Safe to import anywhere: functions do nothing on the server
// or before the trackers load, and never throw. Event list and params: docs/TRACKING_PLAN.md.

type Params = Record<string, unknown>;
declare global {
  interface Window {
    gtag?: (...a: unknown[]) => void;
    clarity?: (...a: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

// Never send personal data, even if a caller passes it by mistake.
const PII = /^(name|full_name|email|phone|mobile|message|text|college|address)$/i;
// Params worth filtering Clarity recordings by (Clarity "custom tags").
const TAGS = new Set(["location", "course_category", "item_variant", "form_name", "cta_text", "method", "search_term", "reason", "platform"]);

const fns = () => (typeof window === "undefined" ? {} : { gtag: typeof window.gtag === "function" ? window.gtag : undefined, clarity: typeof window.clarity === "function" ? window.clarity : undefined });

export function trackEvent(name: string, params: Params = {}) {
  try {
    const event = name.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
    const clean = Object.fromEntries(Object.entries(params).filter(([k, v]) => v !== undefined && v !== null && v !== "" && !PII.test(k)).slice(0, 25)
      .map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 100) : v]));
    if (process.env.NODE_ENV !== "production") console.debug("[analytics]", event, clean);
    const { gtag, clarity } = fns();
    gtag?.("event", event, clean);
    if (clarity) {
      clarity("event", event);
      for (const [k, v] of Object.entries(clean)) if (TAGS.has(k) && typeof v !== "object") clarity("set", k, String(v));
    }
  } catch { /* analytics must never break the page */ }
}

// The first page view can run before the GA snippet has set up gtag: retry for up to 5 s.
export function trackPageView(url: string, tries = 20) {
  try {
    const { gtag } = fns();
    if (!gtag) { if (tries > 0) setTimeout(() => trackPageView(url, tries - 1), 250); return; }
    gtag("event", "page_view", { page_path: url, page_location: location.origin + url, page_title: document.title });
  } catch { /* ignore */ }
}

// id must be our internal user id (a random UUID), never an email or phone number.
export function identifyUser(id: string, role: string) {
  try {
    const { gtag, clarity } = fns();
    gtag?.("set", "user_properties", { role });
    clarity?.("identify", id);
    clarity?.("set", "role", role);
  } catch { /* ignore */ }
}

// GA4 ecommerce item for a course. Pure: safe on the server (e.g. to fill data-track-item).
export const courseItem = (c: { slug: string; title: string; fee: number; mode: string; track?: string | null }, trackName?: string) => ({
  item_id: c.slug, item_name: c.title, item_category: trackName || c.track || "", item_variant: c.mode, price: c.fee, currency: "INR", quantity: 1,
});
