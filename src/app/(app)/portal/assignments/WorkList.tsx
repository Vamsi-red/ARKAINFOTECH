import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { myCourses } from "@/lib/learning";
import { WORK_STATUS } from "@/lib/lms-core";
import { dayLabel } from "@/lib/periods";
import { todayIST } from "@/lib/enquiry-query";
import { Empty, PageTitle } from "@/components/app/ui";

// Assignments or projects from every course the student is in; submitting stays on the course page (Open goes to it).
export default async function WorkList({ kind }: { kind: "assignment" | "project" }) {
  const label = kind === "project" ? "Projects" : "Assignments";
  const { profile } = await requireStudent(`/portal/${kind}s`);
  const sb = await createClient(), mine = await myCourses(sb, profile.id), today = todayIST();
  const batches = mine.flatMap((c) => (c.batch ? [c.batch] : []));
  const { data: tasks } = batches.length ? await sb.from("assignments").select("id, batch_id, title, due_on").in("batch_id", batches).eq("kind", kind).order("due_on", { ascending: true, nullsFirst: false }) : { data: [] };
  const { data: subs } = tasks?.length ? await sb.from("submissions").select("assignment_id, status, grade").eq("student_id", profile.id).in("assignment_id", tasks.map((t) => t.id)) : { data: [] };
  const sub = (id: string) => subs?.find((s) => s.assignment_id === id);
  const todo = (id: string) => !sub(id) || sub(id)!.status === "changes";
  const rows = [...(tasks ?? [])].sort((a, b) => Number(todo(b.id)) - Number(todo(a.id)));
  return (
    <>
      <PageTitle title={label} sub={kind === "project" ? "Projects your trainers set in every course. Build them, then submit the link or file from the course page." : "Assignments from every course you're in. Open one to read it and submit your work."} />
      {!rows.length ? <Empty>No {label.toLowerCase()} yet. Your trainer adds them to your batch as the course goes on.</Empty> : (
        <div className="card overflow-x-auto p-0"><table className="table">
          <thead><tr><th>{kind === "project" ? "Project" : "Assignment"}</th><th>Course</th><th>Due</th><th>Status</th><th></th></tr></thead>
          <tbody>{rows.map((t) => {
            const c = mine.find((m) => m.batch === t.batch_id), s = sub(t.id), late = todo(t.id) && t.due_on && t.due_on < today;
            return (
              <tr key={t.id}>
                <td className="font-medium text-ink">{t.title}</td><td>{c?.title}</td>
                <td className={late ? "font-semibold text-red-600" : undefined}>{t.due_on ? dayLabel(t.due_on) : "-"}{late ? " (late)" : ""}</td>
                <td>{s ? <span className={`pill ${WORK_STATUS[s.status]?.cls}`}>{WORK_STATUS[s.status]?.label}{s.status === "approved" && s.grade ? ` · ${s.grade}` : ""}</span> : <span className="pill bg-mist text-slate-500">Not started</span>}</td>
                <td><Link className="font-semibold text-brand-600 underline" href={`/portal/courses/${c?.slug}#work-${t.id}`}>{todo(t.id) ? "Open and submit" : "Open"}</Link></td>
              </tr>);
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
