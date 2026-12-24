import "server-only";

// Transactional email through Resend (free tier: 3,000/month). Does nothing until
// RESEND_API_KEY and EMAIL_FROM are set, so the site works without it.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const emailConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
export const adminInbox = () => process.env.ADMIN_NOTIFY_EMAIL ?? "";

export async function sendEmail(to: string | string[], subject: string, lines: string[], cta?: { label: string; url: string }, replyTo?: string) {
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!emailConfigured() || !list.length) return false;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0b1640">
    <p style="font-size:20px;font-weight:700;color:#0b1f73;margin:0 0 16px">Arka Infotech</p>
    ${lines.map((l) => `<p style="line-height:1.6;margin:0 0 12px">${esc(l)}</p>`).join("")}
    ${cta ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:#0b1f73;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>` : ""}
    <p style="color:#5f6b85;font-size:13px;margin-top:28px">Learn. Grow. Shine. | Arka Infotech Pvt. Ltd</p></div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: list, subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!res.ok) console.error("email failed", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("email error", e);
    return false;
  }
}

export const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";
