import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCourse, getCourses, getTracks, getTrainers, inr, modules } from "@/lib/catalog";
import { getContent, waLink } from "@/lib/content";
import { peekSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Cards, Crumbs, Faqs, PageHead, Timeline, WaBtn } from "@/components/site/ui";
import { Enquiry, Testimonials, Trainers } from "@/components/site/sections";
import LeadForm from "@/components/site/LeadForm";
import BrochureButton from "@/components/site/BrochureButton";
import WaitlistButton from "@/components/site/WaitlistButton";
import { batchLabel, upcomingBatches } from "@/lib/sales";
import TrackOnMount from "@/components/TrackOnMount";
import { courseItem } from "@/lib/analytics";
import { has } from "@/lib/roles";
import { MIN_ENROL } from "@/lib/gst";

type P = { params: Promise<{ slug: string }>; searchParams?: Promise<{ code?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await getCourse((await params).slug);
  if (!c) return {};
  const title = c.seo_title || c.title, description = c.seo_description || c.summary;
  return { title: c.seo_title ? { absolute: c.seo_title } : c.title, description, robots: c.published ? undefined : { index: false },
    alternates: { canonical: `/courses/${c.slug}` }, openGraph: { title, description, images: c.image_url ? [c.image_url] : undefined } };
}

const IMGS = ["/images/learn-1.webp", "/images/learn-2.webp", "/images/learn-3.webp", "/images/learn-4.webp", "/images/learn-5.webp"];

export default async function CoursePage({ params, searchParams }: P) {
  const course = await getCourse((await params).slug);
  const code = ((await searchParams)?.code ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
  if (!course) notFound();
  const [tracks, all, trainers, { contact, compare, faqs }, { user, profile }, batches] = await Promise.all([getTracks(), getCourses(), getTrainers(course.id), getContent(), peekSession(), upcomingBatches(course.id)]);
  const draft = !course.published;
  if (draft && profile?.role !== "admin" && !has(profile, "manager")) notFound(); // drafts: Arka team preview only
  const next = batches.find((b) => b.seats_left !== 0);
  const checkout = (batch?: string) => {
    const q = new URLSearchParams(Object.entries({ batch, code }).filter(([, v]) => v) as [string, string][]).toString();
    return `/checkout/${course.slug}${q ? `?${q}` : ""}`;
  };
  let enrolled = false;
  if (user) {
    const sb = await createClient();
    const { data } = await sb.from("enrolments").select("id").eq("course_id", course.id).eq("student_id", user.id).eq("status", "active").maybeSingle();
    enrolled = !!data;
  }
  const track = tracks.find((t) => t.slug === course.track);
  const mentor = course.mode === "Mentor-Led";
  const wa = waLink(contact, `Hi Arka Infotech, I would like to enrol in ${course.title} (${inr(course.fee)}). Please share the next steps.`);
  const item = JSON.stringify(courseItem(course, track?.name));
  const from = course.fee * 100 > MIN_ENROL; // enrol with ₹1,000 now, the rest later (checkout)
  const buy = enrolled
    ? <a className="btn" href={`/portal/courses/${course.slug}`}>Go to my course</a>
    : <a className="btn" href={checkout(next?.id)} data-track="add_to_cart" data-track-item={item}>{from ? `Enrol now · from ${inr(MIN_ENROL / 100)}` : `Enrol now · ${inr(course.fee)}`}</a>;

  return (
    <>
      {draft ? <p className="wrap" style={{ background: "#fff4d6", padding: "10px 16px", borderRadius: 10, marginTop: 16 }}>Draft preview: only the Arka team can see this page. Publish the course to show it to everyone.</p> : null}
      <TrackOnMount event="view_item" params={{ currency: "INR", value: course.fee, items: [courseItem(course, track?.name)] }} />
      <Crumbs items={[["Courses", "/courses"], [course.title]]} />
      <PageHead eyebrow={`${track?.name ?? course.track} · ${course.mode}`} title={course.title} lede={course.summary}>
        {buy}<WaBtn href={wa} cls="ghost">Enrol via WhatsApp</WaBtn>
      </PageHead>
      <section className="pad-s wrap"><div className="course-top">
        <div className="prose rise">
          <h2 style={{ marginTop: 0 }}>About this course</h2>
          {course.description.split(/\n{2,}/).map((p) => <p key={p}>{p}</p>)}
          {course.skills.length ? <><h3>Skills you learn</h3><ul>{course.skills.map((s) => <li key={s}>{s}</li>)}</ul></> : null}
          <h3>What is included</h3><ul>{course.included.map((s) => <li key={s}>{s}</li>)}</ul>
          {modules(course).length ? <><h3>Syllabus</h3><ol>{modules(course).map((m) => <li key={m.title}><b>{m.title}:</b> {m.description}</li>)}</ol></> : null}
          <div style={{ marginTop: 20 }}><BrochureButton courseId={course.id} courseTitle={course.title} hasSample={!!course.sample_url} /></div>
          {compare.length && (course.mode === "Self-Paced" || mentor) ? <><h3>How this mode works</h3><table><tbody>{compare.map((r) => <tr key={r.label}><th>{r.label}</th><td>{mentor ? r.mentor : r.self}</td></tr>)}</tbody></table></> : null}
        </div>
        <aside className="course-card price-card">
          <div className="badges"><span className="badge">{track?.name}</span><span className="badge">{course.mode}</span>{course.original_fee && course.original_fee > course.fee ? <span className="badge hot">Special offer</span> : null}</div>
          <div><span className="now">{inr(course.fee)}</span>{course.original_fee && course.original_fee > course.fee ? <span className="was">{inr(course.original_fee)}</span> : null}</div>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>+ GST: 9% CGST + 9% SGST{from ? <><br />Enrol with {inr(MIN_ENROL / 100)} now and pay the rest later.</> : null}</p>
          <dl>
            {course.original_fee && course.original_fee > course.fee ? <><dt>You save</dt><dd>{inr(course.original_fee - course.fee)}</dd></> : null}
            {course.duration ? <><dt>Duration</dt><dd>{course.duration}</dd></> : null}
            <dt>Mode</dt><dd>{course.mode}</dd><dt>Certificate</dt><dd>Yes</dd>
            {next ? <><dt>Next batch</dt><dd>{batchLabel(next).split(" · ")[1].replace("starts ", "")}{next.seats_left !== null ? <><br /><b style={{ color: next.seats_left <= 5 ? "#c0262d" : undefined }}>{next.seats_left} seats left</b></> : null}</dd></> : null}
          </dl>
          {buy}
          <WaBtn href={wa} cls="ghost">Enrol via WhatsApp</WaBtn>
          <a className="btn ghost" href={`tel:+91${contact.phone}`}>Call {contact.phone}</a>
          <BrochureButton courseId={course.id} courseTitle={course.title} hasSample={!!course.sample_url} />
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>Secure payment by Razorpay: UPI, cards, net banking and wallets. Access starts as soon as payment succeeds.</p>
        </aside>
      </div></section>
      {batches.length ? (
        <section className="pad-s wrap" id="batches">
          <div className="sec-head"><p className="eyebrow">Upcoming batches</p><h2 className="h-sec reveal">Pick your start date</h2></div>
          <div className="cc">{batches.map((b) => (
            <div className="c rise" key={b.id}><h3>{b.name}</h3><p>{batchLabel(b).split(" · ")[1]}</p>{b.schedule ? <p>{b.schedule}</p> : null}
              <p><b style={{ color: b.seats_left !== null && b.seats_left <= 5 ? "#c0262d" : undefined }}>{b.seats_left === null ? "Seats open" : b.seats_left === 0 ? "Batch full" : `${b.seats_left} seats left`}</b></p>
              {b.seats_left !== 0 && !enrolled ? <a className="link" href={checkout(b.id)} data-track="add_to_cart" data-track-item={item} data-track-batch={b.name}>Book this batch</a> : null}
              {b.seats_left === 0 && !enrolled ? <WaitlistButton courseId={course.id} batchName={b.name} /> : null}</div>
          ))}</div>
        </section>
      ) : null}
      <section className="news" id="syllabus"><div className="wrap">
        <div className="pimg"><img data-par src="/images/course-side.webp" alt="" /></div>
        <div><p className="eyebrow">Free</p><h2 className="h-sec reveal">{course.sample_url ? "Download the brochure + a free sample lesson" : "Download the course brochure"}</h2>
          <p className="lede">Fees, modules, projects and batch details in one PDF. Fill in your details and it&apos;s yours straight away.</p>
          <LeadForm courseId={course.id} hasSample={!!course.sample_url} /></div>
      </div></section>
      <Timeline eyebrow="Course structure" title="What you’ll cover" lede="Practical modules that build towards a live project you can show in interviews."
        steps={modules(course).map((m, i) => ({ title: m.title, text: m.description, img: IMGS[i % IMGS.length] }))} />
      <Trainers trainers={trainers} />
      <Cards eyebrow="Other options" title="You might also like" items={all.filter((x) => x.id !== course.id).map((x) => ({ h: x.title, p: `${x.summary} ${inr(x.fee)}.`, img: x.image_url, href: `/courses/${x.slug}`, link: "View course" }))} />
      <Testimonials />
      <Faqs items={faqs} />
      <Enquiry courseId={course.id} />
    </>
  );
}
