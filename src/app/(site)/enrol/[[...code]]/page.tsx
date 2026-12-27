import type { Metadata } from "next";
import { getCourses, getTracks } from "@/lib/catalog";
import { getContent, waLink } from "@/lib/content";
import { peekSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { openLink } from "@/lib/register";
import { paymentsOpenFor, razorpayTestMode } from "@/lib/razorpay";
import { Crumbs, PageHead } from "@/components/site/ui";
import { branchOf } from "@/lib/branches";
import Register from "./Register";

export async function generateMetadata({ params }: { params: Promise<{ code?: string[] }> }): Promise<Metadata> {
  const { code } = await params;
  return { title: "Registration", description: "Register for an Arka Infotech course: your details, choose your course, pay securely and get your receipt instantly.",
    alternates: { canonical: "/enrol" }, ...(code ? { robots: { index: false } } : {}) };
}

// Guided registration. /enrol = pick courses at their listed fee; /enrol/<code> = a counsellor's link with the fee locked.
export default async function Page({ params }: { params: Promise<{ code?: string[] }> }) {
  const { code } = await params;
  const linkCode = (code?.[0] ?? "").toUpperCase();
  const [courses, tracks, { contact }, { profile }, link] = await Promise.all([getCourses(), getTracks(), getContent(), peekSession(), linkCode ? openLink(linkCode) : null]);
  const linkCourses = link ? (await createAdminClient().from("courses").select("id, title, track").in("id", link.course_ids)).data ?? [] : [];
  const me = profile?.role === "student" ? profile : null;
  const prefill = link ? { name: link.name, email: link.email ?? "", phone: link.phone ?? "" } : me ? { name: me.full_name, email: me.email ?? "", phone: me.phone ?? "" } : { name: "", email: "", phone: "" };
  return (
    <>
      <Crumbs items={[["Registration"]]} />
      <PageHead eyebrow="Registration" title="Registration form" lede="Enrol securely: enter your details, choose your course and pay. Your receipt and portal access arrive straight away." />
      <section className="pad-s wrap">
        {linkCode && !link ? (
          <div className="reg-card"><h2>This link has expired or was already used</h2>
            <p className="muted">Registration links are valid for a limited time and work once. Ask your counsellor for a new one, or <a className="link" href="/enrol">enrol here</a>.</p></div>
        ) : link?.approval === "needed" || link?.approval === "rejected" ? (
          <div className="reg-card"><h2>This link is waiting for approval</h2>
            <p className="muted">Your counsellor will message you as soon as it&apos;s ready. Questions? {contact.whatsapp ? <a className="link" href={waLink(contact, "Hi Arka Infotech, my enrolment link is waiting for approval.")}>Message us on WhatsApp</a> : "Contact us."}</p></div>
        ) : (
          <Register
            prefill={prefill}
            tracks={tracks.map((t) => ({ slug: t.slug, name: t.name, branch: branchOf(t.branch) }))}
            courses={courses.filter((c) => c.fee > 0).map((c) => ({ id: c.id, slug: c.slug, title: c.title, track: c.track ?? "", fee: c.fee, mode: c.mode }))}
            link={link ? { code: link.code, fee: link.fee, paid: link.paid, balance: link.balance, min: link.min, due: link.due_on, courses: link.course_ids.map((id) => linkCourses.find((c) => c.id === id)?.title ?? "Course") } : null}
            enabled={paymentsOpenFor()} testMode={razorpayTestMode()}
            whatsapp={contact.whatsapp ? waLink(contact, "Hi Arka Infotech, I need help with registration.") : ""}
          />
        )}
      </section>
    </>
  );
}
