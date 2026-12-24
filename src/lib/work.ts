import { homeFor } from "./auth";
import { niceDay, istTime } from "./hr";

export const PRIORITY = { high: ["High", "bg-red-500"], normal: ["Normal", "bg-sky-500"], low: ["Low", "bg-slate-300"] } as const;
export const TASK_STATUS = { todo: "To do", doing: "In progress", done: "Done" } as const;
export type Priority = keyof typeof PRIORITY;
export type TaskStatus = keyof typeof TASK_STATUS;
export const workFor = (role?: string | null) => `${homeFor(role)}/work`;

// meetings are stored in UTC and typed and shown in IST
const local = (ts: string) => new Date(Date.parse(ts) + 5.5 * 3600e3).toISOString();
export const meetingWhen = (ts: string) => `${niceDay(local(ts).slice(0, 10))} · ${istTime(ts)}`;
export const meetingInput = (ts: string) => local(ts).slice(0, 16); // value for <input type="datetime-local">
export const fileLabel = (path: string) => path.split("/").pop()!.replace(/^\d+-/, ""); // "tasks/<id>/1735-report.pdf" → "report.pdf"
