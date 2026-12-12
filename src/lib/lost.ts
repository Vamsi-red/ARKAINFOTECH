// Why a lead was closed without joining. Keys match the enquiries.lost_reason check constraint.
export const LOST_REASONS = {
  price: "Fee too high", timing: "Timing / batch didn't suit", competitor: "Joined another institute", no_response: "Stopped responding",
  not_eligible: "Not eligible / wrong fit", not_interested: "Not interested any more", other: "Other",
} as const;
export type LostReason = keyof typeof LOST_REASONS;
export const isLostReason = (v: unknown): v is LostReason => typeof v === "string" && v in LOST_REASONS;
