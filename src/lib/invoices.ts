// Invoices to customers who aren't students. Pure helpers: no database here, so scripts/check-templates.mts can test them.

// GST state codes: the first two digits of a GSTIN
export const STATES: Record<string, string> = { "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
  "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana",
  "37": "Andhra Pradesh", "38": "Ladakh" };

export type InvoiceItem = { description: string; sac: string; qty: number; rate: number }; // rate in paise, before GST
export const GST_RATES = [18, 12, 5, 28, 0] as const;

// Taxable value and GST: CGST + SGST (half each) when the customer is in our state, IGST when outside it. No GST when we aren't registered.
export function invoiceTotals(items: InvoiceItem[], rate: number, ourState: string, theirState: string) {
  const taxable = items.reduce((a, i) => a + Math.round(i.qty * i.rate), 0);
  const gst = ourState ? Math.round((taxable * rate) / 100) : 0;
  const local = ourState === theirState;
  const cgst = local ? Math.floor(gst / 2) : 0, sgst = local ? gst - cgst : 0, igst = local ? 0 : gst;
  return { taxable, cgst, sgst, igst, total: taxable + gst };
}

// ARKA/26-27/0007: numbered from 1 in each financial year (April to March)
export const invoiceNo = (fy: number, n: number) => `ARKA/${String(fy % 100).padStart(2, "0")}-${String((fy + 1) % 100).padStart(2, "0")}/${String(n).padStart(4, "0")}`;

export const INVOICE_STATUS: Record<string, [string, string]> = { issued: ["Not paid yet", "bg-amber-50 text-amber-800"], paid: ["Paid", "bg-emerald-50 text-emerald-700"], cancelled: ["Cancelled", "bg-slate-100 text-slate-500"] };

// Rows typed into the invoice form (item_1…item_6): blank rows are skipped; a row needs a description, a quantity and a rate.
export function readItems(get: (k: string) => string): InvoiceItem[] | string {
  const out: InvoiceItem[] = [];
  for (let n = 1; n <= 6; n++) {
    const description = get(`item_${n}`).slice(0, 300), sac = get(`sac_${n}`).replace(/\D/g, "").slice(0, 8);
    const qty = Number(get(`qty_${n}`) || "1"), rate = Number(get(`rate_${n}`).replace(/[₹,\s]/g, ""));
    if (!description && !get(`rate_${n}`)) continue;
    if (!description) return `Line ${n} needs a description.`;
    if (!(qty > 0 && qty <= 100000)) return `Line ${n}: the quantity must be more than 0.`;
    if (!(rate > 0 && rate <= 1e8)) return `Line ${n}: enter the rate in ₹ (before GST).`;
    out.push({ description, sac, qty: Math.round(qty * 100) / 100, rate: Math.round(rate * 100) });
  }
  return out.length ? out : "Add at least one line.";
}
