// What a course needs before it can be published, and where to fix each one. Shared by the actions and the pop-up card.
export const PUBLISH_CHECKS = [
  { key: "duration", label: "Duration", how: "Add how long the course runs, e.g. “12 weeks”.", fix: "f-duration" },
  { key: "syllabus", label: "Syllabus modules", how: "Add at least one module, one per line, like “Docker: build and run containers”.", fix: "f-syllabus" },
  { key: "brochure", label: "Brochure PDF", how: "Upload the course brochure (PDF). Visitors download it after giving their details.", fix: "f-brochure" },
  { key: "trainer", label: "Trainer", how: "Tick a trainer on the course, or pick a trainer on one of its batches. No trainers listed? Add one on the Trainers page first.", fix: "f-trainer" },
  { key: "batch", label: "Upcoming batch", how: "Add a batch with a future start date and “Show” ticked, so students can pick a start date.", fix: "batches" },
] as const;
export type PublishKey = (typeof PUBLISH_CHECKS)[number]["key"];
export const parseMissing = (s?: string) => (s ?? "").split(",").filter((k): k is PublishKey => PUBLISH_CHECKS.some((c) => c.key === k));
