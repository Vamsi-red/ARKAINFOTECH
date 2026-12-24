// Lead stages in pipeline order. "enrolled" shows as Converted and "closed" as Lost;
// a new lead with an owner shows as Assigned (no stage of its own).
export const STAGES = ["new", "contacted", "interested", "counselling", "follow_up", "payment_pending", "enrolled", "closed"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  new: "New", contacted: "Contacted", interested: "Interested", counselling: "Counselling", follow_up: "Follow-up",
  payment_pending: "Payment pending", enrolled: "Converted", closed: "Lost",
};
export const OPEN_STAGES = STAGES.filter((s) => s !== "enrolled" && s !== "closed");
export const WORKING_STAGES = OPEN_STAGES.filter((s) => s !== "new"); // being worked: should have a follow-up date
export const isStage = (s: unknown): s is Stage => STAGES.includes(s as Stage);
export const isOpen = (s: string) => (OPEN_STAGES as string[]).includes(s);
export const stageLabel = (s: string, owner?: string | null) => (s === "new" && owner ? "Assigned" : STAGE_LABEL[s as Stage] ?? s);
// reached this stage or further along (a lost lead reached none)
export const reached = (s: string, at: Stage) => s !== "closed" && STAGES.indexOf(s as Stage) >= STAGES.indexOf(at);

export const MEETING_KINDS: Record<string, string> = { counselling: "Counselling", demo: "Demo class", visit: "Campus visit", other: "Meeting" };
export const leadNo = (n: number | null | undefined) => (n ? `L-${n}` : "");
