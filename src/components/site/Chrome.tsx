import { getContent, waHello } from "@/lib/content";
import { getPlacements, getCourses, getTracks, getTrainers, inr } from "@/lib/catalog";
import { getSession } from "@/lib/auth";
import { Arr, SearchIcon, acc } from "./ui";

const chev = <svg className="chev-r" width="16" height="16" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
const ACCENTS = ["var(--plt)", "var(--cpd)", "var(--psc)"];

export const Symbols = () => (
  <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
    <symbol id="q" viewBox="0 0 40 26"><path fill="#1e8ff0" d="M0 0h16v14L10 26H3l5-12H0zM22 0h16v14l-6 12h-7l5-12h-8z" /></symbol>
    <symbol id="arr" viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" /></symbol>
    <symbol id="down" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.6" /></symbol>
    <symbol id="wa" viewBox="0 0 24 24"><path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" /></symbol>
  </svg>
);

export const Logo = ({ big }: { big?: boolean }) => (
  <a href="/" className="logo" aria-label="Arka Infotech home">
    <img className="mark-img" src="/assets/arka-logo.png" alt="ARKA" style={big ? { height: 40 } : undefined} />
    <span className="txt" style={big ? { maxWidth: "none", opacity: 1 } : undefined}><b>Infotech</b><small>LEARN · GROW · SHINE</small></span>
  </a>
);

function Panel({ id, title, sub, cols, featured, cta }: { id: string; title: string; sub: string; cols: [string, [string, string][]][]; featured?: [string, string][]; cta: [string, string] }) {
  return (
    <section className="mpanel" id={id} aria-label={title}>
      <button className="back" type="button">← Back</button>
      <div className="mp-head"><div><h3>{title}</h3><p>{sub}</p></div></div>
      <div className="mp-cols">{cols.map(([h, links]) => <div key={h}><h4>{h}</h4>{links.map(([u, t]) => <a key={u + t} href={u}>{t}</a>)}</div>)}</div>
      <div className="mp-foot">
        {featured ? <div><h4>Featured</h4><div className="feat-links">{featured.map(([u, t]) => <a key={u} href={u}>{t}</a>)}</div></div> : <div />}
        <a className="mp-cta" href={cta[0]}>{cta[1]} <Arr /></a>
      </div>
    </section>
  );
}

export async function Header() {
  const [{ contact }, tracks, courses, { user, profile }, placed, trainers] = await Promise.all([getContent(), getTracks(), getCourses(), getSession(), getPlacements(), getTrainers()]);
  const modes = [...new Set(courses.map((c) => c.mode))];
  const account = user ? (profile?.role === "admin" ? ["/admin", "Admin"] : profile?.role === "manager" ? ["/manager", "Manager"] : profile?.role === "counsellor" ? ["/sales", "Sales"] : profile?.role === "trainer" ? ["/trainer", "Trainer"] : ["/portal", "My account"]) : ["/login", "Login"];
  return (
    <>
      <a className="skip" href="#main">Skip to main content</a>
      <header className="hdr">
        <div className="left"><button className="burger" aria-label="Toggle menu" aria-expanded="false" data-tip="Main menu"><i><span /></i><span className="l">Menu</span></button></div>
        <Logo />
        <div className="right">
          <div className="tools">
            <button type="button" className="icon-btn a11y-btn" aria-label="Accessibility" aria-expanded="false" data-tip="Accessibility">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="4" r="2" /><path d="M5 8h14M12 8v6l-4 7M12 14l4 7" /></svg></button>
            <a href={waHello(contact)} target="_blank" rel="noopener" className="icon-btn" aria-label="Chat on WhatsApp" data-tip="Chat on WhatsApp"><svg><use href="#wa" /></svg></a>
            <a href={account[0]} className="icon-btn acct-btn" aria-label={account[1]}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6z" /></svg><span>{account[1]}</span></a>
            <button type="button" className="icon-btn search-btn" aria-expanded="false"><SearchIcon s={20} /><span>Search</span></button>
          </div>
          <form className="hsearch" action="/search" role="search"><SearchIcon s={20} />
            <input name="s" aria-label="Search the site" placeholder="Search" autoComplete="off" /><button className="btn">Search</button><button type="button" className="hs-close">Close</button></form>
        </div>
        <div className="a11y" role="dialog" aria-label="Accessibility tools">
          <button type="button" className="a11y-x" aria-label="Close accessibility panel">✕</button>
          {([["dyslexic", "Dyslexia Friendly", " dys"], ["contrast", "High Contrast", ""], ["motion", "Reduce Motion", ""]] as const).map(([k, l, c]) => (
            <label className={`a11y-row${c}`} key={k}><span>{l}</span><input type="checkbox" role="switch" data-a11y={k} /><i className="sw" /></label>
          ))}
          <div className="a11y-row"><span>Increase Text Size</span><button type="button" data-size="1">A+</button></div>
          <div className="a11y-row"><span>Decrease Text Size</span><button type="button" data-size="-1">A−</button></div>
          <button type="button" className="a11y-reset">Reset all</button>
        </div>
      </header>

      <div className="scrim" aria-hidden="true" />
      <div className="menu" role="dialog" aria-label="Main menu">
        <nav className="mrail" aria-label="Main navigation">
          <div className="rail-list">
            {tracks.map((t, i) => <button type="button" className="ri" key={t.slug} data-panel={`p-${t.slug}`} style={acc(ACCENTS[i % 3])}>{t.name} {chev}</button>)}
            <button type="button" className="ri" data-panel="p-modes" style={acc(ACCENTS[tracks.length % 3])}>Learning modes {chev}</button>
            <a href="/courses">All courses</a>{placed.length ? <a href="/placements">Placements</a> : null}{trainers.length ? <a href="/trainers">Trainers</a> : null}<a href="/about">About us</a><a href="/blog">Blog</a><a href="/careers">Careers</a><a href="/contact">Contact</a><a href="/faqs">FAQs</a>
            <a href={account[0]}>{account[1]}</a>
          </div>
          <a className="hub-card" href="/courses"><img src="/images/menu-card.webp" alt="" /><b>Explore courses <Arr /></b></a>
        </nav>
        <div className="mpanels" style={acc("var(--plt)")}>
          {tracks.map((t) => {
            const list = courses.filter((c) => c.track === t.slug);
            const skills = [...new Set(list.flatMap((c) => c.skills))];
            return (
              <Panel key={t.slug} id={`p-${t.slug}`} title={t.name} sub={t.lede}
                cols={[["Courses", list.map((c) => [`/courses/${c.slug}`, `${c.title} · ${inr(c.fee)}`])], ["Skills you learn", skills.map((s) => [`/${t.slug}`, s])]]}
                featured={[["/courses#compare", "Self-Paced vs Mentor-Led"], ["/faqs", "Quick answers"]]} cta={[`/${t.slug}`, `Explore ${t.name}`]} />
            );
          })}
          <Panel id="p-modes" title="Learning modes" sub="Same syllabus, projects and certificate. Pick the pace that suits you."
            cols={modes.map((m) => {
              const list = courses.filter((c) => c.mode === m);
              return [`${m} · from ${inr(Math.min(...list.map((c) => c.fee)))}`, [[`/courses?mode=${encodeURIComponent(m)}`, `All ${m} courses`], ...list.map((c): [string, string] => [`/courses/${c.slug}`, c.title])]];
            })}
            featured={[["/courses#compare", "Self-Paced vs Mentor-Led"]]} cta={["/courses", "See all courses"]} />
        </div>
      </div>
    </>
  );
}

export async function Footer() {
  const [{ brand, contact }, tracks, placed, trainers] = await Promise.all([getContent(), getTracks(), getPlacements(), getTrainers()]);
  return (
    <>
      <div className="foot-wrap">
        <a href="#" className="totop" aria-label="Back to top"><svg width="16" height="16" style={{ rotate: "-90deg", color: "#000" }}><use href="#arr" /></svg></a>
        <footer className="site"><div className="fgrid">
          <div><Logo big />
            <p className="muted" style={{ maxWidth: 380, marginTop: 22, lineHeight: 1.6 }}>{brand.footer_blurb}</p>
            <div className="social">
              {contact.linkedin ? <a href={contact.linkedin} target="_blank" rel="noopener" aria-label="LinkedIn"><svg viewBox="0 0 24 24"><rect width="24" height="24" rx="3" /><path fill="#fff" d="M5 9h3v10H5zM6.5 4.5a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4M10 9h3v1.4c.5-.9 1.6-1.6 3.2-1.6 3 0 3.8 2 3.8 4.6V19h-3v-5c0-1.3-.3-2.4-1.7-2.4S13 12.7 13 14v5h-3z" /></svg></a> : null}
              {contact.instagram ? <a href={contact.instagram} target="_blank" rel="noopener" aria-label="Instagram" className="ig"><svg viewBox="0 0 24 24"><defs><radialGradient id="ig-g" cx="30%" cy="107%" r="150%"><stop offset="0" stopColor="#fdf497" /><stop offset=".05" stopColor="#fdf497" /><stop offset=".45" stopColor="#fd5949" /><stop offset=".6" stopColor="#d6249f" /><stop offset=".9" stopColor="#285AEB" /></radialGradient></defs>
                <rect width="24" height="24" rx="6" fill="url(#ig-g)" /><rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="16.3" cy="7.7" r="1.1" fill="#fff" /></svg></a> : null}
              <a href={waHello(contact)} target="_blank" rel="noopener" aria-label="WhatsApp" className="wa"><svg><use href="#wa" /></svg></a>
            </div></div>
          <div className="fcol"><h5>LINKS</h5><a href="/">Home</a><a href="/courses">Courses</a>{tracks.map((t) => <a key={t.slug} href={`/${t.slug}`}>{t.name}</a>)}{placed.length ? <a href="/placements">Placements</a> : null}{trainers.length ? <a href="/trainers">Trainers</a> : null}<a href="/about">About us</a><a href="/blog">Blog</a><a href="/careers">Careers</a><a href="/contact">Contact</a><a href="/faqs">FAQs</a></div>
          <div className="fcol"><h5>STUDENTS</h5><a href="/login">Student login</a><a href="/register">Create account</a><a href="/portal">My courses</a><a href="/login?next=/admin">Admin login</a><a href="/privacy">Privacy Policy</a><a href="/disclaimer">Disclaimer</a></div>
          <div className="fcol"><h5>CONTACT</h5><a href={`mailto:${contact.email}`}>{contact.email}</a><a href={`tel:+91${contact.phone}`}>{contact.phone}</a><a>{contact.location}</a></div>
        </div><div className="legal">
          <p>© {new Date().getFullYear()} {brand.legal_name}. All rights reserved.</p>
          <p>{brand.tagline}</p>
        </div></footer>
      </div>
      <nav className="quick" aria-label="Quick links">
        {tracks.map((t) => <a key={t.slug} href={`/${t.slug}`}>{t.name.toUpperCase()} <Arr /></a>)}
        <a href="/courses">BUY A COURSE <Arr /></a>
      </nav>
    </>
  );
}
