import type { Metadata, Viewport } from "next";
import "./app.css";
import { inter, jakarta } from "@/lib/fonts";
import AnalyticsSlot from "@/components/AnalyticsSlot";

export const metadata: Metadata = {
  title: { default: "Arka Infotech", template: "%s | Arka Infotech" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${inter.variable}`}>
      <body className="min-h-screen font-sans">{children}<AnalyticsSlot /></body>
    </html>
  );
}
