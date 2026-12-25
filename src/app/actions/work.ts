"use server";
// My Work: tasks, daily reports, projects and meetings.
// Tasks go to yourself or anyone below you in the reporting lines (admins: anyone); meeting action items go to the meeting's people.
// The person doing a task moves it along; whoever gave it, their managers and admins can also edit or delete it.
// Users can only read these tables (RLS); each action checks the rules, then writes with the service key.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/email";
import { tell } from "@/lib/notify";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, isDay, istStamp, niceDay, STAFF_ROLES } from "@/lib/hr";
import { meetingWhen, PRIORITY, TASK_STATUS, workFor, type Priority, type TaskStatus } from "@/lib/work";
import type { Tables } from "@/lib/database.types";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/admin/work", "/sales/work", "/trainer/work", "/manager/work", "/hr/work"]) revalidatePath(p); };
const open = (role: string, rest = "") => ({ label: "Open My Work", url: `${siteUrl()}${workFor(role)}${rest}` });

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
const staff = async (ids: string[]) => ids.length ? ((await createAdminClient().from("profiles").select("id, email, full_name, role").in("id", ids).in("role", [...STAFF_ROLES])).data ?? []) : [];
const meetingPeople = async (id: string) => ((await createAdminClient().from("meeting_people").select("user_id").eq("meeting_id", id)).data ?? []).map((r) => r.user_id);

// ---------- tasks ----------
export async function saveTask(form: FormData) {
  const { user, profile, isAdmin, reports, canManage, here } = await who();
  const id = str(form, "id"), title = str(form, "title").slice(0, 200), details = str(form, "details").slice(0, 4000) || null;
  const assignee = str(form, "assignee_id") || user.id, due = str(form, "due_on"), priority = (str(form, "priority") || "normal") as Priority, project = str(form, "project_id");
  if (!title) go(here, "Give the task a title.", "error");
  if (due && !isDay(due)) go(here, "Pick a due date.", "error");
  if (!(priority in PRIORITY) || !isId(assignee) || (project && !isId(project))) go(here, "Something went wrong. Reload and try again.", "error");
  const { data: to } = await person(assignee);
  if (!to || to.role === "student") go(here, "Pick someone on the team.", "error");
  const db = createAdminClient();
  const before = id ? await loadTask(id, here) : null;
  if (before && !canManage(before)) go(here, "Only whoever gave this task, their managers or an admin can edit it.", "error");
  const fromMeeting = before?.meeting_id ? [before.created_by, ...(await meetingPeople(before.meeting_id))].includes(assignee) : false;
  if (assignee !== user.id && !isAdmin && !reports.includes(assignee) && !fromMeeting) go(here, "You can give tasks to yourself and the people who report to you.", "error");
  if (project && !(await db.from("projects").select("id").eq("id", project).maybeSingle()).data) go(here, "That project was deleted.", "error");
  const row = { title, details, assignee_id: assignee, due_on: due || null, priority, project_id: project || null };
  const { data: saved, error } = before ? await db.from("tasks").update(row).eq("id", before.id).select("id").single() : await db.from("tasks").insert({ ...row, created_by: user.id }).select("id").single();
  if (error || !saved) go(here, error?.message ?? "Could not save the task.", "error");
  if (assignee !== user.id && before?.assignee_id !== assignee) {
    await tell(to!, `New task from ${profile.full_name || "your manager"}: ${title}`, [
      `${profile.full_name || "Your manager"} gave you a task: ${title}.`, ...(due ? [`Due ${niceDay(due)}.`] : []), ...(priority === "high" ? ["Marked high priority."] : []), ...(details ? [details] : []),
    ], open(to!.role, `#task-${saved!.id}`));
  }
  refresh(); go(`${here}${project ? `?project=${project}` : ""}#task-${saved!.id}`, before ? "Task saved." : assignee === user.id ? "Task added." : `Task given to ${to!.full_name || to!.email}.`);
}

export async function setTaskStatus(form: FormData) {
  const { user, profile, canManage, here } = await who();
  const t = await loadTask(str(form, "id"), here), status = str(form, "status") as TaskStatus;
  if (!(status in TASK_STATUS)) go(here, "Something went wrong. Reload and try again.", "error");
  if (t.assignee_id !== user.id && !canManage(t)) go(here, "Only the person doing it, whoever gave it or their managers can change this task.", "error");
  await createAdminClient().from("tasks").update({ status, done_at: status === "done" ? new Date().toISOString() : null }).eq("id", t.id);
  if (status === "done" && t.created_by && t.created_by !== user.id) {
    const { data: by } = await person(t.created_by);
    if (by) await tell(by, `Done: ${t.title}`, [`${profile.full_name || "Someone"} marked “${t.title}” as done.`], open(by.role, `#task-${t.id}`));
  }
  refresh(); go(`${str(form, "back") || here}#task-${t.id}`, status === "done" ? "Marked as done." : status === "doing" ? "Started." : "Moved back to to do.");
}

export async function deleteTask(form: FormData) {
  const { canManage, here } = await who();
  const t = await loadTask(str(form, "id"), here);
  if (!canManage(t)) go(here, "Only whoever gave this task, their managers or an admin can delete it.", "error");
  await createAdminClient().from("tasks").delete().eq("id", t.id);
  refresh(); go(here, "Task deleted.");
}

// a comment, a file (uploaded by the browser to work-files/tasks/<task>/…; storage RLS checks they can see the task), or both
export async function addComment(form: FormData) {
  const { user, profile, here } = await who();
  const id = str(form, "task_id"), body = str(form, "body").slice(0, 2000), file = str(form, "file_path");
  if (!isId(id)) go(here, "Task not found.", "error");
  if (!body && !file) go(`${here}#task-${id}`, "Write a comment or attach a file first.", "error");
  if (file && !new RegExp(`^tasks/${id}/[^/]+$`).test(file)) go(`${here}#task-${id}`, "That file didn't upload. Try again.", "error");
  const { data: seen } = await (await createClient()).from("tasks").select("id, title, assignee_id, created_by").eq("id", id).maybeSingle(); // RLS: only tasks they can see
  if (!seen) go(here, "Task not found.", "error");
  await createAdminClient().from("task_comments").insert({ task_id: id, author_id: user.id, body, file_path: file || null });
  for (const pid of new Set([seen!.assignee_id, seen!.created_by].filter((x): x is string => !!x && x !== user.id))) {
    const { data: p } = await person(pid);
    if (p) await tell(p, `Comment on “${seen!.title}”`, [`${profile.full_name || "Someone"}: ${body || "attached a file."}`], open(p.role, `#task-${id}`));
  }
  refresh(); go(`${here}#task-${id}`, file ? "File attached." : "Comment added.");
}

// ---------- daily reports ----------
export async function saveReport(form: FormData) {
  const { user, here } = await who();
  const back = `${here}?tab=reports`, today = todayIST(), day = str(form, "day") || today;
  const done = str(form, "done").slice(0, 4000), text = (k: string, n: number) => str(form, k).slice(0, n) || null;
  if (!isDay(day) || day > today || day < addDays(today, -3)) go(back, "You can write reports for today and the 3 days before.", "error");
  if (!done) go(back, "Write what you got done.", "error");
  const { error } = await createAdminClient().from("daily_reports").upsert({ user_id: user.id, day, done, doing: text("doing", 4000), blockers: text("blockers", 2000), tomorrow: text("tomorrow", 2000) }, { onConflict: "user_id,day" });
  if (error) go(back, error.message, "error");
  refresh(); go(back, `Report for ${niceDay(day)} saved.`);
}

export async function commentReport(form: FormData) {
  const { user, profile, isAdmin, reports, here } = await who();
  const uid = str(form, "user_id"), day = str(form, "day"), comment = str(form, "comment").slice(0, 2000) || null, back = `${here}?tab=team&day=${day}`;
  if (!isId(uid) || !isDay(day)) go(back, "Something went wrong. Reload and try again.", "error");
  if (!isAdmin && !reports.includes(uid)) go(back, "You can comment on reports from people who work under you.", "error");
  const { data } = await createAdminClient().from("daily_reports").update({ comment, comment_by: user.id, comment_at: new Date().toISOString() }).eq("user_id", uid).eq("day", day).select("user_id");
  if (!data?.length) go(back, "That report was not found.", "error");
  const { data: p } = await person(uid);
  if (comment && p) await tell(p, `${profile.full_name || "Your manager"} commented on your report for ${niceDay(day)}`, [comment], open(p.role, "?tab=reports"));
  refresh(); go(`${back}#report-${uid}`, "Comment saved.");
}

// ---------- projects ----------
export async function saveProject(form: FormData) {
  const { user, isAdmin, here } = await who();
  const back = `${here}?tab=projects`, id = str(form, "id"), name = str(form, "name").slice(0, 120), owner = str(form, "owner_id") || user.id, due = str(form, "due_on");
  const status = str(form, "status") === "done" ? "done" : "active";
  if (!name) go(back, "Give the project a name.", "error");
  if ((due && !isDay(due)) || !isId(owner) || (id && !isId(id))) go(back, "Something went wrong. Reload and try again.", "error");
  if (!(await staff([owner])).length) go(back, "Pick someone on the team to own it.", "error");
  const db = createAdminClient();
  const row = { name, details: str(form, "details").slice(0, 4000) || null, owner_id: owner, due_on: due || null, status };
  if (id) {
    const { data: p } = await db.from("projects").select("created_by, owner_id").eq("id", id).maybeSingle();
    if (!p) go(back, "That project was deleted.", "error");
    if (!isAdmin && p!.created_by !== user.id && p!.owner_id !== user.id) go(back, "Only the project's owner, whoever made it or an admin can edit it.", "error");
    await db.from("projects").update(row).eq("id", id);
  } else await db.from("projects").insert({ ...row, created_by: user.id });
  refresh(); go(back, id ? "Project saved." : "Project added.");
}

export async function deleteProject(form: FormData) {
  const { user, isAdmin, here } = await who();
  const back = `${here}?tab=projects`, id = str(form, "id");
  const { data: p } = isId(id) ? await createAdminClient().from("projects").select("created_by").eq("id", id).maybeSingle() : { data: null };
  if (!p) go(back, "That project was deleted.", "error");
  if (!isAdmin && p!.created_by !== user.id) go(back, "Only whoever made the project or an admin can delete it.", "error");
  await createAdminClient().from("projects").delete().eq("id", id); // its tasks stay, without a project
  refresh(); go(back, "Project deleted. Its tasks are kept.");
}

// ---------- meetings ----------
async function loadMeeting(id: string, back: string) {
  const { data } = isId(id) ? await createAdminClient().from("meetings").select("*").eq("id", id).maybeSingle() : { data: null };
  if (!data) go(back, "That meeting was cancelled.", "error");
  return data!;
}

export async function saveMeeting(form: FormData) {
  const { user, profile, isAdmin, here } = await who();
  const back = `${here}?tab=meetings`, id = str(form, "id"), title = str(form, "title").slice(0, 200), at = str(form, "starts_at"), minutes = Number(str(form, "minutes")) || 30;
  if (!title) go(back, "Give the meeting a title.", "error");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) || !isDay(at.slice(0, 10))) go(back, "Pick a date and time.", "error");
  if (minutes < 5 || minutes > 600) go(back, "Pick how long it runs.", "error");
  const startsAt = istStamp(at.slice(0, 10), at.slice(11, 16));
  const before = id ? await loadMeeting(id, back) : null;
  if (before && !isAdmin && before.created_by !== user.id) go(back, "Only whoever set up the meeting or an admin can change it.", "error");
  const organiser = before ? before.created_by : user.id; // not in meeting_people
  const people = await staff([...new Set(form.getAll("people").map(String).filter((x) => isId(x) && x !== organiser))]);
  if (!people.length) go(back, "Invite at least one person.", "error");
  const row = { title, starts_at: startsAt, minutes, place: str(form, "place").slice(0, 500) || null, agenda: str(form, "agenda").slice(0, 4000) || null };
  const db = createAdminClient();
  const { data: m, error } = before ? await db.from("meetings").update(row).eq("id", before.id).select("id").single() : await db.from("meetings").insert({ ...row, created_by: user.id }).select("id").single();
  if (error || !m) go(back, error?.message ?? "Could not save the meeting.", "error");
  const was = before ? await meetingPeople(before.id) : [], keep = people.map((p) => p.id);
  const gone = was.filter((x) => !keep.includes(x));
  if (gone.length) await db.from("meeting_people").delete().eq("meeting_id", m!.id).in("user_id", gone);
  await db.from("meeting_people").upsert(keep.map((user_id) => ({ meeting_id: m!.id, user_id })), { onConflict: "meeting_id,user_id", ignoreDuplicates: true });
  const moved = before && (before.starts_at !== startsAt || before.place !== row.place);
  const lines = [`When: ${meetingWhen(startsAt)} (${minutes} min)`, ...(row.place ? [`Where: ${row.place}`] : []), ...(row.agenda ? [`Agenda: ${row.agenda}`] : [])];
  for (const p of people.filter((p) => !was.includes(p.id) || moved))
    await tell(p, `${was.includes(p.id) ? "Meeting changed" : "Meeting invite"}: ${title}`, [`${profile.full_name || "Someone"} ${was.includes(p.id) ? "changed" : "invited you to"} “${title}”.`, ...lines], open(p.role, `?tab=meetings#meeting-${m!.id}`));
  refresh(); go(`${back}#meeting-${m!.id}`, before ? "Meeting saved." : `Meeting set up. ${people.length} invite${people.length === 1 ? "" : "s"} sent.`);
}

export async function cancelMeeting(form: FormData) {
  const { user, profile, isAdmin, here } = await who();
  const back = `${here}?tab=meetings`, m = await loadMeeting(str(form, "id"), back);
  if (!isAdmin && m.created_by !== user.id) go(back, "Only whoever set up the meeting or an admin can cancel it.", "error");
  const people = await staff((await meetingPeople(m.id)).filter((x) => x !== user.id));
  await createAdminClient().from("meetings").delete().eq("id", m.id); // action items stay as tasks
  if (Date.parse(m.starts_at) > Date.now())
    for (const p of people) await tell(p, `Cancelled: ${m.title}`, [`${profile.full_name || "Someone"} cancelled “${m.title}” on ${meetingWhen(m.starts_at)}.`]);
  refresh(); go(back, "Meeting cancelled.");
}

export async function saveNotes(form: FormData) {
  const { user, isAdmin, here } = await who();
  const back = `${here}?tab=meetings`, m = await loadMeeting(str(form, "id"), back);
  if (!isAdmin && m.created_by !== user.id && !(await meetingPeople(m.id)).includes(user.id)) go(back, "Only the meeting's people can write its notes.", "error");
  await createAdminClient().from("meetings").update({ notes: str(form, "notes").slice(0, 8000) || null }).eq("id", m.id);
  refresh(); go(`${back}#meeting-${m.id}`, "Notes saved.");
}

export async function addActionItem(form: FormData) {
  const { user, profile, isAdmin, here } = await who();
  const back = `${here}?tab=meetings`, m = await loadMeeting(str(form, "meeting_id"), back);
  const title = str(form, "title").slice(0, 200), assignee = str(form, "assignee_id"), due = str(form, "due_on");
  if (!isAdmin && m.created_by !== user.id) go(`${back}#meeting-${m.id}`, "Only whoever set up the meeting or an admin can add action items.", "error");
  if (!title) go(`${back}#meeting-${m.id}`, "Write the action item.", "error");
  if (due && !isDay(due)) go(`${back}#meeting-${m.id}`, "Pick a due date.", "error");
  if (![m.created_by, ...(await meetingPeople(m.id))].includes(assignee)) go(`${back}#meeting-${m.id}`, "Action items go to someone in the meeting.", "error");
  const { data: t } = await createAdminClient().from("tasks").insert({ title, assignee_id: assignee, created_by: user.id, due_on: due || null, meeting_id: m.id }).select("id").single();
  const { data: to } = await person(assignee);
  if (to && assignee !== user.id)
    await tell(to, `Action item from “${m.title}”: ${title}`, [`${profile.full_name || "Someone"} gave you an action item from the meeting “${m.title}”: ${title}.`, ...(due ? [`Due ${niceDay(due)}.`] : [])], open(to.role, `#task-${t?.id}`));
  refresh(); go(`${back}#meeting-${m.id}`, "Action item added. It's in their tasks.");
}

// ---------- notifications ----------
export async function markAllRead() {
  const { here } = await who();
  await (await createClient()).from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null); // RLS: only their own
  go(`${here}?tab=alerts`, "All marked as read.");
}

// Their own email choices (staff in My Work → Notifications, students on their profile). Bells always arrive.
export async function saveEmailSettings(form: FormData) {
  const { user, profile } = await getSession();
  if (!user || !profile) redirect("/login");
  const raw = str(form, "back"), back = /^\/(admin|sales|trainer|manager|hr|accounts|placement-cell|operations)\/work\?tab=alerts$|^\/portal\/profile$/.test(raw) ? raw : "/";
  const on = (k: string) => form.get(k) === "on", student = profile.role === "student";
  const db = createAdminClient();
  const { error } = await db.from("profiles").update({ email_alerts: on("email_alerts"), class_reminders: on("class_reminders"), ...(student ? {} : { daily_email: on("daily_email") }) }).eq("id", user.id);
  if (error) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(error.message)}#email-settings`);
  const email = (profile.email ?? "").toLowerCase();
  if (student && email) { // offers and news: the same list the unsubscribe link uses
    if (on("offers")) await db.from("email_optouts").delete().eq("email", email);
    else await db.from("email_optouts").upsert({ email }, { onConflict: "email", ignoreDuplicates: true });
  }
  revalidatePath(back.split("?")[0]);
  redirect(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent("Email settings saved.")}#email-settings`);
}
