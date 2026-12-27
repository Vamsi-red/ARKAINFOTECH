import "server-only";
import { createAdminClient } from "./supabase/admin";
import { sendEmail, siteUrl } from "./email";
import { notify } from "./notify";
import type { Rules } from "./rules-core";
import { addDays, holidaySet, hrSettings, istTime, niceDay, probationEnd, STAFF_ROLES, weekday } from "./hr";
import { workFor } from "./work";
import { has } from "@/lib/roles";
import { meFor } from "./auth";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Daily work alerts, from the 9:00 IST job. Every alert has a key, so running twice in a day adds and sends nothing new.
export async function workAlerts(today: string, rules: Rules) {
  const db = createAdminClient(), s = await hrSettings(), yesterday = addDays(today, -1), site = siteUrl();
  const { data } = await db.from("profiles").select("id, full_name, email, role, extra_roles, reports_to, employment_status, joined_on, email_alerts, daily_email").in("role", [...STAFF_ROLES]).eq("is_demo", false);
  const staff = data ?? [], byId = new Map(staff.map((p) => [p.id, p]));
  const nm = (id: string) => byId.get(id)?.full_name || byId.get(id)?.email || "someone";
  const sent = { days: 0, absent: 0, reports: 0, probation: 0, reviews: 0, renewals: 0, students: 0 };

  // 1) Your day: overdue and due-today tasks, today's meetings. Bell for everyone with something; email when a task is overdue or there's a meeting.
  const [{ data: tasks }, { data: meetings }] = await Promise.all([
    db.from("tasks").select("assignee_id, title, due_on").neq("status", "done").lte("due_on", today).order("due_on"),
    db.from("meetings").select("id, title, starts_at, created_by, place").gte("starts_at", `${today}T00:00:00+05:30`).lte("starts_at", `${today}T23:59:59+05:30`).order("starts_at"),
  ]);
  const mp = meetings?.length ? (await db.from("meeting_people").select("meeting_id, user_id").in("meeting_id", meetings.map((m) => m.id))).data ?? [] : [];
  for (const p of rules.your_day.on ? staff : []) {
    const mine = (tasks ?? []).filter((t) => t.assignee_id === p.id), late = mine.filter((t) => t.due_on! < today), dueToday = mine.filter((t) => t.due_on === today);
    const ms = (meetings ?? []).filter((m) => m.created_by === p.id || mp.some((x) => x.meeting_id === m.id && x.user_id === p.id));
    if (!mine.length && !ms.length) continue;
    const title = [late.length ? `${plural(late.length, "overdue task")}` : null, dueToday.length ? `${dueToday.length} due today` : null, ms.length ? `${plural(ms.length, "meeting")} today` : null].filter(Boolean).join(" · ");
    const lines = [...late.map((t) => `• Overdue since ${niceDay(t.due_on!)}: ${t.title}`), ...dueToday.map((t) => `• Due today: ${t.title}`), ...ms.map((m) => `• Meeting at ${istTime(m.starts_at)}: ${m.title}${m.place ? ` (${m.place})` : ""}`)];
    const url = `${workFor(p.role)}${mine.length ? "" : "?tab=meetings"}`;
    if (!(await notify([{ user_id: p.id, title, body: lines.join(" "), url, key: `day:${today}:${p.id}` }])).length) continue;
    sent.days++;
    if (p.email && p.daily_email && (late.length || ms.length)) await sendEmail(p.email, `Today: ${title}`, [`Good morning ${(p.full_name || "there").split(" ")[0]},`, ...lines.slice(0, 20)], { label: "Open My Work", url: `${site}${url}` });
  }

  // 2) Didn't check in yesterday (a working day, not on leave) → their manager. Only people who use check-in
  // (checked in at least once in the last 14 days), so a team that doesn't use it gets no noise.
  const offYesterday = s.weekOff.includes(weekday(yesterday)) || (await holidaySet(yesterday, yesterday)).has(yesterday);
  const { data: leave } = await db.from("leave_requests").select("user_id, kind").eq("status", "approved").lte("from_day", yesterday).gte("to_day", yesterday);
  const away = new Set((leave ?? []).filter((l) => l.kind !== "wfh").map((l) => l.user_id));
  if (!offYesterday && rules.absent.on) {
    const { data: att } = await db.from("staff_attendance").select("user_id, day").not("check_in", "is", null).gte("day", addDays(today, -14)).lt("day", today);
    const uses = new Set((att ?? []).map((a) => a.user_id)), wasIn = new Set((att ?? []).filter((a) => a.day === yesterday).map((a) => a.user_id));
    const missing = staff.filter((p) => p.role !== "admin" && uses.has(p.id) && !wasIn.has(p.id) && !away.has(p.id) && p.reports_to && byId.has(p.reports_to));
    for (const boss of new Set(missing.map((p) => p.reports_to!))) {
      const b = byId.get(boss)!, list = missing.filter((p) => p.reports_to === boss).map((p) => nm(p.id)).join(", ");
      const title = `Didn't check in on ${niceDay(yesterday)}: ${list}`, url = `${workFor(b.role)}?tab=team&day=${yesterday}`;
      if (!(await notify([{ user_id: boss, title, url, key: `absent:${yesterday}:${boss}` }])).length) continue;
      sent.absent++;
      if (b.email && b.email_alerts) await sendEmail(b.email, title, [`These people didn't check in on ${niceDay(yesterday)} and weren't on leave: ${list}.`, "If they were working, HR can correct the attendance register."], { label: "Open your team", url: `${site}${url}` });
    }
  }

  // 3) Missed daily report (only when HR turns the reminder on): bell only.
  if (s.reportReminder && !offYesterday) {
    const { data: reps } = await db.from("daily_reports").select("user_id").eq("day", yesterday);
    const did = new Set((reps ?? []).map((r) => r.user_id));
    sent.reports = (await notify(staff.filter((p) => p.role !== "admin" && !did.has(p.id) && !away.has(p.id) && (!p.joined_on || p.joined_on <= yesterday)).map((p) => ({
      user_id: p.id, title: `No daily report for ${niceDay(yesterday)}`, body: "You can still write it today.", url: `${workFor(p.role)}?tab=reports&day=${yesterday}`, key: `report:${yesterday}:${p.id}`,
    })))).length;
  }

  // 4) Probation ending: a week before and on the day → HR (or the admins if there's no one in HR).
  if (s.probation > 0 && rules.probation.on) {
    const hr = staff.filter((p) => has(p, "hr")), to = hr.length ? hr : staff.filter((p) => p.role === "admin");
    for (const p of staff.filter((x) => x.employment_status === "probation" && x.joined_on)) {
      const e = probationEnd(p.joined_on!, s.probation);
      if (e !== today && e !== addDays(today, rules.probation.n)) continue;
      const title = `${nm(p.id)}'s probation ${e === today ? "ends today" : `ends on ${niceDay(e)}`}`, url = `/hr/employees/${p.id}`;
      if (!(await notify(to.map((h) => ({ user_id: h.id, title, body: "Confirm them, extend it or end it on their employee page.", url, key: `probation:${p.id}:${e}:${e === today ? 0 : rules.probation.n}:${h.id}` })))).length) continue;
      sent.probation++;
      const emails = to.filter((h) => h.email_alerts).map((h) => h.email).filter((x): x is string => !!x);
      if (emails.length) await sendEmail(emails, title, [`${nm(p.id)} joined on ${niceDay(p.joined_on!)}; ${s.probation} months of probation ${e === today ? "end today" : `end on ${niceDay(e)}`}.`, "Change their status on their employee page once you decide."], { label: "Open their details", url: `${site}${url}` });
    }
  }

  // 4b) Performance reviews: some days before the due date and on the day → whoever's turn it is: the person (self-assessment),
  // then their manager, or HR when they have no manager.
  if (rules.reviews.on) {
    const { data: due } = await db.from("reviews").select("id, user_id, period, due_on, status, reviewer_id").in("status", ["self", "manager"]).in("due_on", [today, addDays(today, rules.reviews.n)]);
    const hr = staff.filter((p) => has(p, "hr")), hrTo = hr.length ? hr : staff.filter((p) => p.role === "admin");
    for (const r of (due ?? []).filter((x) => byId.has(x.user_id))) {
      const self = r.status === "self", boss = r.reviewer_id ? byId.get(r.reviewer_id) : undefined;
      const to = self ? [byId.get(r.user_id)!] : boss ? [boss] : hrTo, on = r.due_on === today ? "today" : `on ${niceDay(r.due_on)}`;
      const title = self ? `Your self-assessment for ${r.period} is due ${on}` : `Review to write: ${nm(r.user_id)}, due ${on}`;
      const url = (p: (typeof staff)[number]) => (self ? `${meFor(p.role)}#reviews` : boss ? `${meFor(p.role)}?s=to-review#to-review` : "/hr/reviews");
      const body = self ? "Write your self-assessment on My HR." : `${nm(r.user_id)} has written their self-assessment. Rate them and write your feedback.`;
      const got = await notify(to.map((p) => ({ user_id: p.id, title, body, url: url(p), key: `review:${r.id}:${r.status}:${r.due_on === today ? 0 : rules.reviews.n}:${p.id}` })));
      if (!got.length) continue;
      sent.reviews++;
      for (const p of to.filter((x) => x.email_alerts && x.email)) await sendEmail(p.email!, title, [body], { label: "Open it", url: `${site}${url(p)}` });
    }
  }

  // 4b) Renewals due in N days (14 unless Admin → Rules says otherwise) and on the day → whoever looks after it, else Operations (the admins if none).
  if (rules.renewals.on) {
    const { data: due } = await db.from("renewals").select("id, name, due_on, amount, owner_id").in("due_on", [today, addDays(today, rules.renewals.n)]);
    const ops = staff.filter((p) => has(p, "operations")), opsTo = ops.length ? ops : staff.filter((p) => p.role === "admin");
    for (const r of due ?? []) {
      const to = r.owner_id && byId.has(r.owner_id) ? [byId.get(r.owner_id)!] : opsTo, on = r.due_on === today ? "today" : `on ${niceDay(r.due_on)}`;
      const title = `Renewal due ${on}: ${r.name}`, body = `${r.amount ? `About ₹${(r.amount / 100).toLocaleString("en-IN")}. ` : ""}Renew it, then press Renewed on the Renewals page.`;
      const got = await notify(to.map((p) => ({ user_id: p.id, title, body, url: "/operations/renewals", key: `renewal:${r.id}:${r.due_on}:${r.due_on === today ? 0 : rules.renewals.n}:${p.id}` })));
      if (!got.length) continue;
      sent.renewals++;
      for (const p of to.filter((x) => x.email_alerts && x.email)) await sendEmail(p.email!, title, [body], { label: "Open Renewals", url: `${site}/operations/renewals` });
    }
  }

  // 5) Students absent from their last few marked classes in a batch (3 unless Admin → Rules says otherwise) → the batch's trainer.
  // Fires again only if they miss another.
  const { data: sess } = !rules.absent_students.on ? { data: [] } : await db.from("class_sessions").select("id, batch_id, starts_at").is("cancelled_at", null).gte("starts_at", new Date(Date.now() - 45 * 864e5).toISOString()).lt("starts_at", new Date().toISOString());
  if (sess?.length) {
    const at = new Map(sess.map((x) => [x.id, x]));
    const { data: marks } = await db.from("attendance").select("session_id, student_id, present").in("session_id", sess.map((x) => x.id));
    const streak = new Map<string, { batch: string; student: string; n: number; stop: boolean; last: string }>();
    for (const m of [...(marks ?? [])].sort((a, b) => at.get(b.session_id)!.starts_at.localeCompare(at.get(a.session_id)!.starts_at))) { // newest first
      const batch = at.get(m.session_id)!.batch_id, k = `${batch}:${m.student_id}`;
      const v = streak.get(k) ?? { batch, student: m.student_id, n: 0, stop: false, last: m.session_id };
      if (!v.stop) { if (m.present) v.stop = true; else v.n++; }
      streak.set(k, v);
    }
    const flagged = [...streak.values()].filter((v) => v.n >= rules.absent_students.n);
    if (flagged.length) {
      const [{ data: bs }, { data: kids }] = await Promise.all([
        db.from("batches").select("id, name, trainer_id, courses(title)").in("id", [...new Set(flagged.map((f) => f.batch))]),
        db.from("profiles").select("id, full_name, email").in("id", flagged.map((f) => f.student)),
      ]);
      for (const b of (bs ?? []).filter((x) => x.trainer_id && byId.has(x.trainer_id))) {
        const list = flagged.filter((f) => f.batch === b.id), t = byId.get(b.trainer_id!)!, url = `/trainer/batches/${b.id}`;
        const who = (id: string) => { const k = (kids ?? []).find((x) => x.id === id); return k?.full_name || k?.email || "A student"; };
        const got = await notify(list.map((f) => ({ user_id: t.id, title: `${who(f.student)} missed ${f.n} classes in a row`, body: `${b.courses?.title ?? ""} · ${b.name}`, url, key: `absent3:${f.batch}:${f.student}:${f.last}` })));
        if (!got.length) continue;
        sent.students += got.length;
        if (t.email && t.email_alerts) await sendEmail(t.email, `${plural(got.length, "student")} missing classes: ${b.courses?.title ?? b.name}`, [
          `These students in ${b.name} have missed their last few classes:`, ...list.map((f) => `• ${who(f.student)}: ${f.n} in a row`), "A quick call or message often brings them back.",
        ], { label: "Open the batch", url: `${site}${url}` });
      }
    }
  }

  // keep the bell short: drop notifications after 60 days
  await db.from("notifications").delete().lt("created_at", new Date(Date.now() - 60 * 864e5).toISOString());
  return sent;
}
