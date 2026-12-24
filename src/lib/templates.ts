// Message templates (WhatsApp, SMS and email): {name} {course} {fee} {batch} {link} {due_amount} {due_date}. Pure, used on server and client.
export type TemplateVars = Partial<Record<"name" | "course" | "fee" | "batch" | "link" | "due_amount" | "due_date", string>>;
export const TEMPLATE_FIELDS = ["name", "course", "fee", "batch", "link", "due_amount", "due_date"] as const;

// Unknown or empty placeholders become a neutral word so messages never show "{fee}".
const FALLBACK: Record<string, string> = { name: "there", course: "the course", fee: "as discussed", batch: "a date we will confirm soon", link: "our website", due_amount: "the amount", due_date: "the due date" };
export const fillTemplate = (body: string, v: TemplateVars) =>
  body.replace(/\{(\w+)\}/g, (_, k: string) => (v as Record<string, string | undefined>)[k]?.trim() || FALLBACK[k] || "");

// wa.me needs digits with country code; Indian 10-digit numbers get 91.
export const waNumber = (phone: string) => phone.replace(/\D/g, "").replace(/^0(\d{10})$/, "$1").replace(/^(\d{10})$/, "91$1");
export const waLink = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
// Opens the phone's messages app with the text filled in ("?&body=" works on both Android and iPhone).
export const smsLink = (phone: string, text: string) => `sms:+${waNumber(phone)}?&body=${encodeURIComponent(text)}`;
export const firstName = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";

// "Send receipt on WhatsApp": opens WhatsApp to the student with receipt no., amount and the portal link (they sign in to view/print it).
export const receiptWhatsApp = (p: { phone: string; name?: string | null; receiptNo: number | string; amountPaise: number; course?: string | null; site: string }) =>
  waLink(p.phone, [
    `Hi ${firstName(p.name) || "there"}, thank you for your payment to Arka Infotech.`,
    `Receipt: ARKA-${p.receiptNo}`, `Amount: ₹${(p.amountPaise / 100).toLocaleString("en-IN")}`, ...(p.course ? [`Course: ${p.course}`] : []),
    `View or download your receipt anytime in your student portal: ${p.site}/portal/payments`,
  ].join("\n"));
