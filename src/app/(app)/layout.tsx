import type { Metadata, Viewport } from "next";
import "./app.css";
import { jakarta } from "@/lib/fonts";
import AnalyticsSlot from "@/components/AnalyticsSlot";

export const metadata: Metadata = {
  title: { default: "Arka Infotech", template: "%s | Arka Infotech" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0b1f73" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className="min-h-screen font-sans">{children}<AnalyticsSlot /></body>
    </html>
  );
}
