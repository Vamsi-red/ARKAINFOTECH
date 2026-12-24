"use server";
// My Work: tasks. Anyone on the team gives tasks to themselves or to anyone below them in the reporting lines
// (admins: anyone). The person doing it moves it along; whoever gave it, their managers and admins can also edit or delete it.
// Users can only read tasks (RLS); each action checks the rules, then writes with the service key.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { isDay, niceDay } from "@/lib/hr";
import { PRIORITY, TASK_STATUS, workFor, type Priority, type TaskStatus } from "@/lib/work";
import type { Tables } from "@/lib/database.types";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/admin/work", "/sales/work", "/trainer/work", "/manager/work", "/hr/work"]) revalidatePath(p); };

async function who() {
  const { user, profile } = await requireStaff();
  const isAdmin = profile.role === "admin";
  const reports = isAdmin ? [] : ((await (await createClient()).rpc("my_reports")).data ?? []);
  const canManage = (t: Pick<Tables<"tasks">, "created_by" | "assignee_id">) => isAdmin || t.created_by === user.id || reports.includes(t.assignee_id);
  return { user, profile, isAdmin, reports, canManage, here: workFor(profile.role) };
}
async function loadTask(id: string, here: string) {
  if (!isId(id)) go(here, "Task not found.", "error");
  const { data } = await createAdminClient().from("tasks").select("*").eq("id", id).maybeSingle();
  if (!data) go(here, "That task was deleted.", "error");
  return data!;
}
const person = (id: string | null) => (id ? createAdminClient().from("profiles").select("id, email, full_name, role").eq("id", id).maybeSingle() : Promise.resolve({ data: null }));

export async function saveTask(form: FormData) {
  const { user, profile, isAdmin, reports, canManage, here } = await who();
  const id = str(form, "id"), title = str(form, "title").slice(0, 200), details = str(form, "details").slice(0, 4000) || null;
  const assignee = str(form, "assignee_id") || user.id, due = str(form, "due_on"), priority = (str(form, "priority") || "normal") as Priority;
  if (!title) go(here, "Give the task a title.", "error");
  if (due && !isDay(due)) go(here, "Pick a due date.", "error");
  if (!(priority in PRIORITY) || !isId(assignee)) go(here, "Something went wrong. Reload and try again.", "error");
  const { data: to } = await person(assignee);
  if (!to || to.role === "student") go(here, "Pick someone on the team.", "error");
  if (assignee !== user.id && !isAdmin && !reports.includes(assignee)) go(here, "You can give tasks to yourself and the people who report to you.", "error");
  const db = createAdminClient();
  const before = id ? await loadTask(id, here) : null;
  if (before && !canManage(before)) go(here, "Only whoever gave this task, their managers or an admin can edit it.", "error");
  const row = { title, details, assignee_id: assignee, due_on: due || null, priority };
  const { data: saved, error } = before ? await db.from("tasks").update(row).eq("id", before.id).select("id").single() : await db.from("tasks").insert({ ...row, created_by: user.id }).select("id").single();
  if (error || !saved) go(here, error?.message ?? "Could not save the task.", "error");
  if (assignee !== user.id && before?.assignee_id !== assignee && to!.email) {
    await sendEmail(to!.email, `New task from ${profile.full_name || "your manager"}: ${title}`, [
      `${profile.full_name || "Your manager"} gave you a task: ${title}.`, ...(due ? [`Due ${niceDay(due)}.`] : []), ...(priority === "high" ? ["Marked high priority."] : []), ...(details ? [details] : []),
    ], { label: "Open My Work", url: `${siteUrl()}${workFor(to!.role)}#task-${saved!.id}` });
  }
  refresh(); go(`${here}#task-${saved!.id}`, before ? "Task saved." : assignee === user.id ? "Task added." : `Task given to ${to!.full_name || to!.email}.`);
}

export async function setTaskStatus(form: FormData) {
  const { user, profile, canManage, here } = await who();
  const t = await loadTask(str(form, "id"), here), status = str(form, "status") as TaskStatus;
  if (!(status in TASK_STATUS)) go(here, "Something went wrong. Reload and try again.", "error");
  if (t.assignee_id !== user.id && !canManage(t)) go(here, "Only the person doing it, whoever gave it or their managers can change this task.", "error");
  await createAdminClient().from("tasks").update({ status, done_at: status === "done" ? new Date().toISOString() : null }).eq("id", t.id);
  if (status === "done" && t.created_by && t.created_by !== user.id) {
    const { data: by } = await person(t.created_by);
    if (by?.email) await sendEmail(by.email, `Done: ${t.title}`, [`${profile.full_name || "Someone"} marked “${t.title}” as done.`], { label: "Open My Work", url: `${siteUrl()}${workFor(by.role)}#task-${t.id}` });
  }
  refresh(); go(`${here}#task-${t.id}`, status === "done" ? "Marked as done." : status === "doing" ? "Started." : "Moved back to to do.");
}

export async function deleteTask(form: FormData) {
  const { canManage, here } = await who();
  const t = await loadTask(str(form, "id"), here);
  if (!canManage(t)) go(here, "Only whoever gave this task, their managers or an admin can delete it.", "error");
  await createAdminClient().from("tasks").delete().eq("id", t.id);
  refresh(); go(here, "Task deleted.");
}

export async function addComment(form: FormData) {
  const { user, profile, here } = await who();
  const id = str(form, "task_id"), body = str(form, "body").slice(0, 2000);
  if (!body) go(`${here}#task-${id}`, "Write a comment first.", "error");
  const { data: seen } = isId(id) ? await (await createClient()).from("tasks").select("id, title, assignee_id, created_by").eq("id", id).maybeSingle() : { data: null }; // RLS: only tasks they can see
  if (!seen) go(here, "Task not found.", "error");
  await createAdminClient().from("task_comments").insert({ task_id: id, author_id: user.id, body });
  for (const pid of new Set([seen!.assignee_id, seen!.created_by].filter((x): x is string => !!x && x !== user.id))) {
    const { data: p } = await person(pid);
    if (p?.email) await sendEmail(p.email, `Comment on “${seen!.title}”`, [`${profile.full_name || "Someone"}: ${body}`], { label: "Open My Work", url: `${siteUrl()}${workFor(p.role)}#task-${id}` });
  }
  refresh(); go(`${here}#task-${id}`, "Comment added.");
}
