import type { MetadataRoute } from "next";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/manager", "/portal", "/checkout", "/api/", "/auth/", "/search"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
