import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCourse, getTracks, inr, modules } from "@/lib/catalog";
import { Crumbs } from "@/components/site/ui";

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await getCourse((await params).slug);
  return c ? { title: `${c.title} syllabus`, robots: { index: false } } : {};
}

// Printable syllabus (what the lead form hands out when no PDF has been uploaded).
export default async function Syllabus({ params }: P) {
  const course = await getCourse((await params).slug);
  if (!course?.published) notFound();
  const track = (await getTracks()).find((t) => t.slug === course.track);
  return (
    <>
      <Crumbs items={[["Courses", "/courses"], [course.title, `/courses/${course.slug}`], ["Syllabus"]]} />
      <section className="pad-s wrap"><div className="prose" style={{ maxWidth: 780, margin: "0 auto" }}>
        <p className="eyebrow">{track?.name} · {course.mode}</p>
        <h1 style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-.03em", margin: "16px 0" }}>{course.title} — syllabus</h1>
        <p>{course.summary}</p>
        <table><tbody>
          <tr><th>Fee</th><td>{inr(course.fee)}{course.original_fee ? ` (was ${inr(course.original_fee)})` : ""}</td></tr>
          {course.duration ? <tr><th>Duration</th><td>{course.duration}</td></tr> : null}
          <tr><th>Includes</th><td>{course.included.join(", ")}</td></tr>
          {course.skills.length ? <tr><th>Skills</th><td>{course.skills.join(", ")}</td></tr> : null}
        </tbody></table>
        <h2>Modules</h2>
        <ol>{modules(course).map((m) => <li key={m.title}><b>{m.title}</b> — {m.description}</li>)}</ol>
        <div className="btn-row" style={{ marginTop: 30 }}><a className="btn" href={`/courses/${course.slug}`}>Enrol in this course</a></div>
      </div></section>
    </>
  );
}
