import type { Metadata, Viewport } from "next";
import "./site.css";
import { jakarta } from "@/lib/fonts";
import { Announcement, Header, Footer, Symbols } from "@/components/site/Chrome";
import SiteEffects from "@/components/site/SiteEffects";
import AnalyticsSlot from "@/components/AnalyticsSlot";
import Script from "next/script";
import OfferPopupSlot from "@/components/site/OfferPopupSlot";
import AskArkaSlot from "@/components/site/AskArkaSlot";
import Attribution from "@/components/site/Attribution";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Arka Infotech Pvt. Ltd | Learn. Grow. Shine. Job-Ready IT Courses", template: "%s | Arka Infotech" },
  description: "Job-ready IT courses in Data Science, DevOps, Full Stack Development, Cloud Computing and Cyber Security, with live projects and internships.",
  alternates: { canonical: "./" }, // each page points at its own clean URL (no ?query)
  openGraph: { siteName: "Arka Infotech", type: "website", images: [{ url: "/images/share.jpg", width: 1200, height: 630, alt: "Arka Infotech: Learn. Grow. Shine." }] },
};
export const viewport: Viewport = { themeColor: "#0b1f73" };

// applies saved accessibility settings before first paint (same as the static site)
const A11Y = `try{const a=JSON.parse(localStorage.getItem("a11y")||"{}");for(const k in a)if(a[k])document.documentElement.classList.add("a11y-"+k);if(a.size)document.documentElement.style.setProperty("--zoom",1+a.size*.1)}catch(e){}`;

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <body>
        <Script id="a11y-prefs" strategy="beforeInteractive">{A11Y}</Script>
        <Symbols />
        <Announcement />
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <SiteEffects />
        <OfferPopupSlot />
        <AskArkaSlot />
        <Attribution />
        <AnalyticsSlot />
      </body>
    </html>
  );
}
