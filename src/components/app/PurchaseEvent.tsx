"use client";
import { useEffect } from "react";
import { track } from "@/components/Analytics";

// GA4 purchase conversion, sent once per payment even if the page is reloaded.
export default function PurchaseEvent({ id, value, item }: { id: string; value: number; item: string }) {
  useEffect(() => {
    const key = "ga-purchase-" + id;
    if (localStorage.getItem(key)) return;
    const send = () => {
      if (!window.gtag) return false;
      track("purchase", { transaction_id: id, value, currency: "INR", items: [{ item_name: item, price: value, quantity: 1 }] });
      localStorage.setItem(key, "1");
      return true;
    };
    if (!send()) { const t = setTimeout(send, 2500); return () => clearTimeout(t); }
  }, [id, value, item]);
  return null;
}
