import "server-only";
import crypto from "node:crypto";

// Razorpay over its REST API (no SDK needed). Keys come from env; test keys start with rzp_test_.
const keyId = () => process.env.RAZORPAY_KEY_ID ?? "";
const keySecret = () => process.env.RAZORPAY_KEY_SECRET ?? "";

export const razorpayConfigured = () => !!keyId() && !!keySecret();
export const razorpayTestMode = () => keyId().startsWith("rzp_test_");
// Open to everyone signed in, test keys included (owner asked to test as a student on the live site).
// ponytail: while test keys are in, anyone can "pay" with a test card and get enrolled; switch to rzp_live_ keys soon and delete test enrolments.
export const paymentsOpenFor = () => razorpayConfigured();
export const publicKeyId = () => keyId();

export type RazorpayOrder = { id: string; amount: number; currency: string; status: string };

export async function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>): Promise<RazorpayOrder> {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${keyId()}:${keySecret()}`).toString("base64"),
    },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Razorpay order failed (${res.status}): ${await res.text()}`);
  return res.json();
}

const hmac = (secret: string, data: string) => crypto.createHmac("sha256", secret).update(data).digest("hex");
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Checkout handler signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret)
export const verifyPaymentSignature = (orderId: string, paymentId: string, signature: string) =>
  !!keySecret() && same(hmac(keySecret(), `${orderId}|${paymentId}`), signature);

// Webhook signature: HMAC_SHA256(raw body, webhook secret)
export const verifyWebhookSignature = (rawBody: string, signature: string) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
  return !!secret && same(hmac(secret, rawBody), signature);
};
