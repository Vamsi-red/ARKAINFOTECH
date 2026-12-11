import type { Metadata, Viewport } from "next";
import "./site.css";
import { jakarta } from "@/lib/fonts";
import { Header, Footer, Symbols } from "@/components/site/Chrome";
import SiteEffects from "@/components/site/SiteEffects";
import Analytics from "@/components/Analytics";
import Script from "next/script";
import OfferPopupSlot from "@/components/site/OfferPopupSlot";
import Attribution from "@/components/site/Attribution";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Arka Infotech Pvt. Ltd | Learn. Grow. Shine — Job-Ready IT Courses", template: "%s – Arka Infotech" },
  description: "Industry-oriented Data Science & DevOps training, live projects, and internships to make you job-ready.",
  openGraph: { siteName: "Arka Infotech", type: "website", images: ["/assets/arka-logo.png"] },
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
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <SiteEffects />
        <OfferPopupSlot />
        <Attribution />
        <Analytics />
      </body>
    </html>
  );
}
