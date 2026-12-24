import { homeFor } from "./auth";

// My Work: task labels and each role's page.
export const PRIORITY = { high: ["High", "bg-red-500"], normal: ["Normal", "bg-sky-500"], low: ["Low", "bg-slate-300"] } as const;
export const TASK_STATUS = { todo: "To do", doing: "In progress", done: "Done" } as const;
export type Priority = keyof typeof PRIORITY;
export type TaskStatus = keyof typeof TASK_STATUS;
export const workFor = (role?: string | null) => `${homeFor(role)}/work`;
