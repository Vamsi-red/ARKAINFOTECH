// What a course needs before it can be published, and where to fix each one. Brochure, trainer and batch are optional:
// without a brochure visitors get the online syllabus page; trainers and batches can be added after it goes live. Shared by the actions and the pop-up card.
export const PUBLISH_CHECKS = [
  { key: "duration", label: "Duration", how: "Add how long the course runs, e.g. “12 weeks”.", fix: "f-duration" },
  { key: "syllabus", label: "Syllabus modules", how: "Add at least one module, one per line, like “Docker: build and run containers”.", fix: "f-syllabus" },
] as const;
export type PublishKey = (typeof PUBLISH_CHECKS)[number]["key"];
export const parseMissing = (s?: string) => (s ?? "").split(",").filter((k): k is PublishKey => PUBLISH_CHECKS.some((c) => c.key === k));
