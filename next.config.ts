import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseWs = supabase.replace(/^http/, "ws");

// Content Security Policy: our own code plus Supabase, Razorpay checkout, GA4, Clarity, Unsplash images, Google Fonts.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://checkout.razorpay.com https://www.googletagmanager.com https://www.clarity.ms https://*.clarity.ms" +
    (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
  `img-src 'self' data: blob: https://images.unsplash.com ${supabase} https://*.razorpay.com https://www.googletagmanager.com https://*.google-analytics.com https://*.clarity.ms https://c.bing.com`,
  `connect-src 'self' https://challenges.cloudflare.com ${supabase} ${supabaseWs} https://*.razorpay.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.clarity.ms`,
  // lesson videos (src/lib/video.ts): YouTube, Vimeo, Google Drive and Loom embeds; video files from storage or any https host
  "frame-src 'self' https://challenges.cloudflare.com https://api.razorpay.com https://checkout.razorpay.com https://www.youtube-nocookie.com https://player.vimeo.com https://drive.google.com https://www.loom.com",
  "media-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Console lab runner (public/lab-runner.html): its own policy. "sandbox allow-scripts" gives it an opaque origin, so code a
// student runs there can't reach the site's cookies or storage; only our portal pages may frame it.
const labCsp = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net; frame-ancestors 'self' ${process.env.NEXT_PUBLIC_SITE_URL ?? ""}`.trim();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { globalNotFound: true, serverActions: { bodySizeLimit: "3mb" } }, // 3mb: a spoken mock-interview answer (up to 3 minutes)
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // the counsellor area is now "Sales"; old links keep working
  async redirects() {
    return [{ source: "/counsellor/:path*", destination: "/sales/:path*", permanent: true }, { source: "/counsellor", destination: "/sales", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path((?!lab-runner\\.html$).*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.razorpay.com\" \"https://api.razorpay.com\")" },
        ],
      },
      // the AI mock interview: the microphone, for speaking answers (this page only; the rule above turns it off everywhere else)
      { source: "/portal/mock-interview", headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" }] },
      { source: "/lab-runner.html", headers: [{ key: "Content-Security-Policy", value: labCsp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "no-referrer" }] },
      // the service worker (push notifications): always fetch the latest
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
};

export default nextConfig;
