"use client";
import { useEffect } from "react";
import { trackEvent, type courseItem } from "@/lib/analytics";

// GA4 purchase: rendered only on the payment page once the SERVER has confirmed the payment (status paid),
// and sent once per payment even if the page is reloaded.
export default function PurchaseEvent({ id, value, item, coupon }: { id: string; value: number; item: ReturnType<typeof courseItem> | null; coupon?: string }) {
  const it = JSON.stringify(item);
  useEffect(() => {
    const key = "ga-purchase-" + id;
    if (localStorage.getItem(key)) return;
    const send = () => {
      if (!window.gtag) return false;
      trackEvent("purchase", { transaction_id: id, value, currency: "INR", coupon, items: it !== "null" ? [JSON.parse(it)] : [] });
      localStorage.setItem(key, "1");
      return true;
    };
    if (!send()) { const t = setTimeout(send, 2500); return () => clearTimeout(t); }
  }, [id, value, it, coupon]);
  return null;
}
