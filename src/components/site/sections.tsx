import { getContent, waHello, waLink } from "@/lib/content";
import { getCourses, getPlacements, getTestimonials, getTracks, inr, type Trainer } from "@/lib/catalog";
import { Star, U, WaBtn, initials } from "./ui";
import EnquiryForm from "./EnquiryForm";
import { allUpcomingBatches } from "@/lib/sales";

export async function Testimonials({ title = "What our students say" }: { title?: string }) {
  const quotes = await getTestimonials();
  if (!quotes.length) return null;
  return (
    <section className="testi"><div className="wrap"><p className="eyebrow">Reviews</p>
      <div className="top"><h2 className="h-sec reveal">{title}</h2><div className="ctrl"><div className="track-line"><i /></div>
        <button className="arrow prev" aria-label="Previous" style={{ transform: "scaleX(-1)" }}><svg><use href="#arr" /></svg></button>
        <button className="arrow next" aria-label="Next"><svg><use href="#arr" /></svg></button></div></div>
      <div className="rail">{quotes.map((q) => (
        <article className="quote" key={q.id}><svg><use href="#q" /></svg><blockquote>“{q.quote}”</blockquote>
          {q.rating ? <p className="stars" aria-label={`${q.rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={n <= q.rating! ? "" : "opacity-25"} />)}</p> : null}
          <footer><div><b>{q.name}</b>{q.role}{q.verified ? <span className="verified">✓ Verified student{q.batch_label ? ` · ${q.batch_label}` : ""}</span> : null}</div><span className="av" aria-hidden="true">{initials(q.name)}</span></footer></article>
      ))}</div></div></section>
  );
}

// Real placements the students agreed to share (Admin → Placements).
export async function Placed() {
  const data = await getPlacements();
  if (!data.length) return null;
  const companies = companyList(data);
  return (
    <section className="pad-s wrap placed">
      <div className="sec-head"><p className="eyebrow">Outcomes</p><h2 className="h-sec reveal">Where our students work</h2>
        <p className="lede">{data.length} student{data.length === 1 ? "" : "s"} placed in jobs and internships at {companies.length} compan{companies.length === 1 ? "y" : "ies"}.</p></div>
      <CompanyChips list={companies} slide />
      <PlacedCards list={data.slice(0, 8)} />
      <p style={{ marginTop: 24 }}><a className="link" href="/placements">See all placements →</a></p>
    </section>
  );
}

type Placement = Awaited<ReturnType<typeof getPlacements>>[number];
// One entry per company (case-insensitive), with the first logo any of its placements has.
export const companyList = (list: Placement[]) => {
  const m = new Map<string, { name: string; logo: string | null }>();
  for (const p of list) { const k = p.company.trim().toLowerCase(), c = m.get(k); if (!c) m.set(k, { name: p.company.trim(), logo: p.company_logo_url }); else if (!c.logo) c.logo = p.company_logo_url; }
  return [...m.values()];
};
// slide: an endless sliding row (pauses on hover) once there are 4+ companies.
export function CompanyChips({ list, slide }: { list: ReturnType<typeof companyList>; slide?: boolean }) {
  const chips = (copy?: boolean) => list.map((c) => <li key={c.name + (copy ? "-copy" : "")} title={c.name} aria-hidden={copy || undefined}>{c.logo ? <img src={c.logo} alt={copy ? "" : c.name} loading="lazy" /> : c.name}</li>);
  if (!slide || list.length < 4) return <ul className="placed-companies">{chips()}</ul>;
  return <div className="mq co-mq" aria-label="Companies our students work at"><ul className="mq-track placed-companies" style={{ ["--mq-time" as string]: `${Math.max(24, list.length * 4)}s` }}>{chips()}{chips(true)}</ul></div>;
}

export function PlacedCards({ list }: { list: Awaited<ReturnType<typeof getPlacements>> }) {
  return (
    <ul className="placed-people">{list.map((p, i) => (
      <li key={i}>
        {p.photo_url ? <img src={p.photo_url} alt="" className="placed-photo" loading="lazy" /> : <span className="placed-photo placed-initials" aria-hidden="true">{initials(p.name ?? "")}</span>}
        <div><b>{p.name}</b><span>{p.role ? `${p.role}, ` : ""}{p.company}{p.kind === "internship" ? " (internship)" : ""}</span>{p.course_title ? <small>{p.course_title}</small> : null}</div>
      </li>))}</ul>
  );
}

export async function Stats({ title = "Practical skills, built for work" }: { title?: string }) {
  const { stats, home } = await getContent();
  if (!stats.length) return null;
  return (
    <section className="stats yellow"><div className="wrap">
      <div><p className="eyebrow">Why Arka</p><h2 className="h-sec reveal">{title}</h2><p className="lede">{home.hero_text}</p></div>
      <div>{stats.map((s) => <div className="stat" key={s.label}><div className="num" data-v={s.value} aria-label={s.value} /><small>{s.label}</small></div>)}</div>
    </div></section>
  );
}

export async function Cta({ img = "/images/cta-banner.webp" }: { img?: string }) {
  const { home, contact } = await getContent();
  return (
    <section className="cta"><img data-par src={U(img, 2000)} alt="" /><div className="in-wrap">
      <h2 className="reveal">{home.offer_title}</h2><p>{home.offer_text}</p>
      <div className="btns"><a className="btn y" href="/courses">Buy a course</a><WaBtn href={waHello(contact)} cls="white" /></div>
    </div></section>
  );
}

export async function Enquiry({ courseId, title = "Send us an enquiry" }: { courseId?: string; title?: string }) {
  const [courses, { contact }] = await Promise.all([getCourses(), getContent()]);
  return (
    <section className="news" id="enquire"><div className="wrap">
      <div className="pimg"><img data-par src={U("/images/enquiry.webp", 1200)} alt="" /></div>
      <div><p className="eyebrow">Enquire</p><h2 className="h-sec reveal">{title}</h2>
        <p className="lede">Tell us which course you are interested in. Our team will call or WhatsApp you with batch details and next steps.</p>
        <EnquiryForm courses={courses.map((c) => ({ id: c.id, label: `${c.title} (${inr(c.fee)})` }))} defaultCourse={courseId} whatsapp={contact.whatsapp} />
      </div></div></section>
  );
}

export async function CompareTable() {
  const { compare, contact } = await getContent();
  const courses = await getCourses();
  const price = (mode: string) => {
    const c = courses.find((x) => x.mode === mode);
    return c ? <>{c.original_fee ? <s className="muted">{inr(c.original_fee)}</s> : null} <b>{inr(c.fee)}</b></> : null;
  };
  return (
    <>
      <table><thead><tr><th></th><th>Self-Paced</th><th>Mentor-Led <span className="badge hot" style={{ marginLeft: 6 }}>Popular</span></th></tr></thead>
        <tbody>{compare.map((r) => <tr key={r.label}><td><b>{r.label}</b></td><td>{r.self}</td><td>{r.mentor}</td></tr>)}
          <tr><td><b>Price</b></td><td>{price("Self-Paced")}</td><td>{price("Mentor-Led")}</td></tr></tbody></table>
      <div className="btn-row" style={{ marginTop: 22 }}>
        <a className="btn" href="/courses?mode=Self-Paced">Self-Paced courses</a>
        <a className="btn ghost" href="/courses?mode=Mentor-Led">Mentor-Led courses</a>
        <WaBtn href={waLink(contact, "Hi Arka Infotech, I would like help choosing between Self-Paced and Mentor-Led.")} cls="ghost">Ask on WhatsApp</WaBtn>
      </div>
    </>
  );
}

export function Trainers({ trainers, title = "Meet your trainers", teaches, more }: { trainers: Trainer[]; title?: string; teaches?: Map<string, string[]>; more?: boolean }) {
  if (!trainers.length) return null;
  return (
    <section className="pad wrap">
      <div className="sec-head"><p className="eyebrow">Trainers</p><h2 className="h-sec reveal">{title}</h2><p className="lede">Learn from people who use these tools at work every day.</p></div>
      <div className="trainers">{trainers.map((t) => (
        <article className="trainer rise" key={t.id}>
          {t.photo_url ? <img src={U(t.photo_url, 300)} alt={t.name} /> : <span className="av" aria-hidden="true">{initials(t.name)}</span>}
          <h3>{t.name}</h3>{t.title ? <b style={{ color: "var(--blue)" }}>{t.title}</b> : null}<p>{t.bio}</p>
          {teaches?.get(t.id)?.length ? <p className="muted" style={{ fontSize: 13 }}>Teaches: {teaches.get(t.id)!.join(", ")}</p> : null}
          {t.linkedin_url ? <a className="link" href={t.linkedin_url} target="_blank" rel="noopener" style={{ textDecoration: "underline" }}>LinkedIn</a> : null}
        </article>
      ))}</div>
      {more ? <p style={{ marginTop: 24 }}><a className="link" href="/trainers">Meet all our trainers →</a></p> : null}
    </section>
  );
}

// "Recognised by" logo strip (Website content → Recognised by). Hidden until Arka adds logos.
export async function Recognitions() {
  const { recognitions, home } = await getContent();
  if (!recognitions.length) return null;
  const title = home.recognition_title || "Trusted. Recognised. Respected.";
  const parts = title.split(/(?<=\.)\s+/);
  return (
    <section className="recog">
      <div className="wrap">
        <p className="recog-pill"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5zm-1.2 14-3.6-3.6 1.4-1.4 2.2 2.2 5-5 1.4 1.4z" /></svg>Recognised by</p>
        <h2 className="recog-title reveal">{parts.length > 1 ? parts.map((p, i) => <span key={i} className={i === 1 ? "hl" : undefined}>{p}{i < parts.length - 1 ? " " : ""}</span>) : title}</h2>
        <div className="recog-row">
          {recognitions.map((r, i) => {
            const card = <><img src={U(r.logo, 400)} alt={r.name} loading="lazy" /><span className="sr">{r.name}</span></>;
            const k = i - (recognitions.length - 1) / 2; // 0 = middle card, negative = left of it, positive = right
            const style = { ["--k" as string]: k, zIndex: 10 - Math.ceil(Math.abs(k)) };
            return r.link
              ? <a key={r.name + r.logo} className="recog-card" style={style} href={r.link} target="_blank" rel="noopener" title={`Verify ${r.name}`}>{card}</a>
              : <div key={r.name + r.logo} className="recog-card" style={style} title={r.name}>{card}</div>;
          })}
        </div>
      </div>
    </section>
  );
}

// "Our partners" logo strip near the bottom of the home page (Website content → Partners). Hidden until partners are added.
// More than 3 logos scroll slowly (pauses on hover); fewer sit in a centred row.
export async function Partners() {
  const { partners, home } = await getContent();
  if (!partners.length) return null;
  const card = (p: (typeof partners)[number], k: string) => {
    const inner = <><img src={U(p.logo, 400)} alt={p.name} loading="lazy" />{p.kind ? <small>{p.kind}</small> : null}</>;
    return p.link
      ? <a key={k} className="partner" href={p.link} target="_blank" rel="noopener" title={p.name}>{inner}</a>
      : <div key={k} className="partner" title={p.name}>{inner}</div>;
  };
  const scroll = partners.length > 3;
  return (
    <section className="partners pad-s">
      <div className="wrap sec-head"><p className="eyebrow">Partners</p><h2 className="h-sec reveal">{home.partners_title || "Our partners"}</h2>
        <p className="lede">{home.partners_text || "Companies and institutions we work with for training, projects and placements."}</p></div>
      {scroll ? (
        <div className="mq" aria-label="Partner logos"><div className="mq-track" style={{ ["--mq-time" as string]: `${Math.max(30, partners.length * 6)}s` }}>
          {partners.map((p, i) => card(p, `a${i}`))}
          <span aria-hidden="true" style={{ display: "contents" }}>{partners.map((p, i) => card(p, `b${i}`))}</span>
        </div></div>
      ) : <div className="wrap partner-row">{partners.map((p, i) => card(p, `p${i}`))}</div>}
    </section>
  );
}

// "Upcoming batches" on the home page (Manager portal → Batches). Hidden when none are scheduled.
export async function UpcomingBatches() {
  const batches = (await allUpcomingBatches(6));
  if (!batches.length) return null;
  const d = (s: string) => new Date(s + "T00:00:00+05:30");
  return (
    <section className="pad-s wrap batches-home">
      <div className="sec-head"><p className="eyebrow">Upcoming batches</p><h2 className="h-sec reveal">Pick your start date</h2>
        <p className="lede">Seats are limited in every batch. Book online in a minute, or message us on WhatsApp.</p></div>
      <div>{batches.map((b) => {
        const full = b.seats_left === 0, low = b.seats_left !== null && b.seats_left <= 5;
        return (
          <div className="ev rise" key={b.id}>
            <div className="date">{d(b.starts_on).toLocaleDateString("en-IN", { day: "numeric", timeZone: "Asia/Kolkata" })}
              <small>{d(b.starts_on).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</small></div>
            <div><h3><a href={`/courses/${b.courses.slug}`}>{b.courses.title}</a></h3>
              <p>{b.name}{b.schedule ? ` · ${b.schedule}` : ""} · {inr(b.courses.fee)}</p>
              <p className={`seats${full ? " full" : low ? " low" : ""}`}>{b.seats_left === null ? "Seats open" : full ? "Batch full" : `${b.seats_left} seat${b.seats_left === 1 ? "" : "s"} left`}</p></div>
            {full ? <a className="btn ghost" href={`/courses/${b.courses.slug}#batches`}>See other dates</a> : <a className="btn" href={`/checkout/${b.courses.slug}?batch=${b.id}`}>Book a seat</a>}
          </div>
        );
      })}</div>
    </section>
  );
}

// Course cards on the home page, straight from Manager portal → Courses (published, in sort order).
export async function CourseCards() {
  const [courses, tracks] = await Promise.all([getCourses(), getTracks()]);
  if (!courses.length) return null;
  const trackName = (s: string) => tracks.find((t) => t.slug === s)?.name ?? s;
  return (
    <section className="pad wrap course-cards">
      <div className="sec-head"><p className="eyebrow">Courses</p><h2 className="h-sec reveal">Choose your course</h2>
        <p className="lede">Practical learning, live projects and a certificate in every course. Learn self-paced or live with a mentor.</p></div>
      <div className="cc-grid">{courses.map((c) => {
        const save = c.original_fee && c.original_fee > c.fee ? c.original_fee - c.fee : 0;
        return (
          <article className="ccard rise" key={c.id}>
            <a href={`/courses/${c.slug}`} className="ccard-img">{c.image_url ? <img src={U(c.image_url, 800)} alt="" loading="lazy" /> : null}
              {save ? <span className="ccard-save">Save {inr(save)}</span> : null}</a>
            <div className="ccard-body">
              <p className="ccard-meta">{trackName(c.track)} · {c.mode}{c.duration ? ` · ${c.duration}` : ""}</p>
              <h3><a href={`/courses/${c.slug}`}>{c.title}</a></h3>
              <p className="ccard-sum">{c.summary}</p>
              <ul>{c.included.slice(0, 3).map((i) => <li key={i}>{i}</li>)}</ul>
              <div className="ccard-foot">
                <p className="ccard-price">{inr(c.fee)}{save ? <s>{inr(c.original_fee!)}</s> : null}</p>
                <div className="btn-row"><a className="btn ghost" href={`/courses/${c.slug}`}>Details</a><a className="btn" href={`/checkout/${c.slug}`}>Buy now</a></div>
              </div>
            </div>
          </article>
        );
      })}</div>
      <div className="btn-row" style={{ justifyContent: "center", marginTop: 36 }}><a className="btn ghost" href="/courses#compare">Compare Self-Paced and Mentor-Led</a></div>
    </section>
  );
}
