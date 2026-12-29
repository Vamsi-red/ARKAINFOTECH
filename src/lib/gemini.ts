import "server-only";
import { createAdminClient } from "./supabase/admin";

// Google Gemini for the AI mentor, the AI mock interview and resume feedback. opts.json asks for a JSON reply (the interview report); opts.file sends a PDF, photo or recording with the last turn (a resume to read, a spoken answer). Key: GEMINI_API_KEY in Vercel (never in code).
// GEMINI_MODEL switches model without a code change; the default is the cheap stable Flash-Lite.
export const AI_PER_DAY = 30; // AI answers a student can get in a day (India time), all three tools together
export type Turn = { role: "user" | "model"; text: string };
type Reply = { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string }; usageMetadata?: { totalTokenCount?: number }; error?: { message?: string } };

export async function askGemini(userId: string, kind: "mentor" | "interview" | "ats", system: string, turns: Turn[], opts: { json?: boolean; file?: { mimeType: string; data: string } } = {}): Promise<{ text: string } | { error: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { error: "The AI tools aren't switched on yet. Please ask the Arka team." };
  const db = createAdminClient();
  const midnight = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T00:00:00+05:30`).toISOString();
  const { count } = await db.from("ai_calls").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", midnight);
  if ((count ?? 0) >= AI_PER_DAY) return { error: `You've used today's ${AI_PER_DAY} AI answers. You get ${AI_PER_DAY} more tomorrow.` };
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((t, i) => ({ role: t.role, parts: [...(i === turns.length - 1 && opts.file ? [{ inlineData: opts.file }] : []), { text: t.text }] })),
      generationConfig: { maxOutputTokens: opts.file ? 4096 : 2048, thinkingConfig: { thinkingLevel: "LOW" }, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
    }),
    signal: AbortSignal.timeout(45_000),
  }).catch((e: Error) => e);
  if (res instanceof Error) return { error: "The AI took too long to answer. Please try again." };
  const data = (await res.json().catch(() => ({}))) as Reply;
  if (!res.ok) {
    console.error("gemini", res.status, data.error?.message);
    return { error: res.status === 429 ? "The AI is busy right now. Try again in a minute." : `The AI couldn't answer just now (code ${res.status}). Please try again.` };
  }
  await db.from("ai_calls").insert({ user_id: userId, kind, tokens: data.usageMetadata?.totalTokenCount ?? 0 });
  const c = data.candidates?.[0], text = c?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!text) return { error: data.promptFeedback?.blockReason || c?.finishReason === "SAFETY" ? "The AI can't help with that one. Try asking another way." : "No answer came back. Please try again." };
  return { text: c?.finishReason === "MAX_TOKENS" && !opts.json ? `${text}\n\n(Cut short. Ask it to continue.)` : text };
}

// Kiran's voice in the AI mock interview: Google's natural text-to-speech (same key), as a base64 WAV. GEMINI_VOICE and
// GEMINI_TTS_MODEL switch voice or model without a code change. On failure the page uses the browser's own voice.
type Spoken = { steps?: { type?: string; content?: { type?: string; data?: string }[] }[]; error?: { message?: string } };
export async function geminiVoice(text: string): Promise<{ audio: string } | { error: number }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { error: 0 };
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      model: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
      input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: "a calm, professional interviewer on a video call: natural pace, warm but serious, conversational" }] }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: process.env.GEMINI_VOICE || "Kore" }] },
    }),
    signal: AbortSignal.timeout(30_000),
  }).catch((e: Error) => e);
  if (res instanceof Error) return { error: 408 };
  const data = (await res.json().catch(() => ({}))) as Spoken;
  if (!res.ok) { console.error("gemini voice", res.status, data.error?.message); return { error: res.status }; }
  const audio = (data.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((c) => c.type === "audio").at(-1)?.data;
  return audio ? { audio } : { error: 204 };
}

