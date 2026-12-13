// Why a lead was closed without joining. Keys match the enquiries.lost_reason check constraint.
export const LOST_REASONS = {
  price: "Fee too high", timing: "Timing / batch didn't suit", competitor: "Joined another institute", no_response: "Stopped responding",
  not_eligible: "Not eligible / wrong fit", not_interested: "Not interested any more", other: "Other",
} as const;
export type LostReason = keyof typeof LOST_REASONS;
export const isLostReason = (v: unknown): v is LostReason => typeof v === "string" && v in LOST_REASONS;

// A custom "Other" reason is kept in the lead's notes as "Lost reason (other): …" (newest note first).
export const LOST_NOTE = "Lost reason (other): ";
export const cleanLostNote = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
export const lostNote = (notes?: string | null) => notes?.split("\n").find((l) => l.includes(LOST_NOTE))?.split(LOST_NOTE)[1]?.trim() || null;
export const lostLabel = (reason?: string | null, notes?: string | null) =>
  reason === "other" ? lostNote(notes) ?? LOST_REASONS.other : reason ? LOST_REASONS[reason as LostReason] ?? reason : null;
