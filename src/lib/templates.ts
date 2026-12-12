// WhatsApp message templates: {name} {course} {fee} {batch} {link} {due_amount} {due_date}. Pure, used on server and client.
export type TemplateVars = Partial<Record<"name" | "course" | "fee" | "batch" | "link" | "due_amount" | "due_date", string>>;
export const TEMPLATE_FIELDS = ["name", "course", "fee", "batch", "link", "due_amount", "due_date"] as const;

// Unknown or empty placeholders become a neutral word so messages never show "{fee}".
const FALLBACK: Record<string, string> = { name: "there", course: "the course", fee: "as discussed", batch: "a date we will confirm soon", link: "our website", due_amount: "the amount", due_date: "the due date" };
export const fillTemplate = (body: string, v: TemplateVars) =>
  body.replace(/\{(\w+)\}/g, (_, k: string) => (v as Record<string, string | undefined>)[k]?.trim() || FALLBACK[k] || "");

// wa.me needs digits with country code; Indian 10-digit numbers get 91.
export const waNumber = (phone: string) => phone.replace(/\D/g, "").replace(/^0(\d{10})$/, "$1").replace(/^(\d{10})$/, "91$1");
export const waLink = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
export const firstName = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";
