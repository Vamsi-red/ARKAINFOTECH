import type { CSSProperties, ReactNode } from "react";

// A star for ratings (drawn, so it looks the same everywhere). Sized by font-size unless a class sets it.
export const Star = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 20 20" width="1em" height="1em" fill="currentColor" aria-hidden="true" className={`inline-block ${className}`}><path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z" /></svg>
);

// Small shared bits for the public site (same markup as the original static templates).
export const acc = (v: string) => ({ "--acc": v }) as CSSProperties;
export const U = (src: string | null | undefined, w: number) =>
  !src ? "" : src.includes("images.unsplash.com") ? src.replace(/w=\d+/, `w=${w}`) : src;

export const Arr = () => <svg width="14" height="14"><use href="#arr" /></svg>;
export const WaIcon = () => <svg width="16" height="16"><use href="#wa" /></svg>;
export const SearchIcon = ({ s = 18 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg>
);

export const WaBtn = ({ href, children = "Chat on WhatsApp", cls = "" }: { href: string; children?: ReactNode; cls?: string }) => (
  <a className={`btn ${cls}`} href={href} target="_blank" rel="noopener"><WaIcon />{children}</a>
);

export const Eyebrow = ({ children, center }: { children: ReactNode; center?: boolean }) => (
  <p className="eyebrow" style={center ? { justifyContent: "center" } : undefined}>{children}</p>
);

export const SecHead = ({ eyebrow, title, lede, center }: { eyebrow: ReactNode; title: ReactNode; lede?: ReactNode; center?: boolean }) => (
  <div className={`sec-head${center ? " center" : ""}`}>
    <p className="eyebrow">{eyebrow}</p>
    <h2 className="h-sec reveal">{title}</h2>
    {lede ? <p className="lede">{lede}</p> : null}
  </div>
);

export const Crumbs = ({ items }: { items: [string, string?][] }) => (
  <nav className="crumbs wrap" aria-label="Breadcrumb">
    <a href="/">Home</a>
    {items.map(([t, h]) => <span key={t}>{h ? <a href={h}>{t}</a> : t}</span>)}
  </nav>
);

export const PageHead = ({ eyebrow, title, lede, children }: { eyebrow: ReactNode; title: ReactNode; lede?: ReactNode; children?: ReactNode }) => (
  <section className="ph wrap">
    <Eyebrow center>{eyebrow}</Eyebrow>
    <h1 className="reveal">{title}</h1>
    {lede ? <p className="lede">{lede}</p> : null}
    {children ? <div className="btn-row">{children}</div> : null}
  </section>
);

export const PhotoHead = ({ eyebrow, title, lede, img, children }: { eyebrow: ReactNode; title: ReactNode; lede: ReactNode; img: string; children?: ReactNode }) => (
  <section className="ph-photo">
    <img src={U(img, 2000)} alt="" />
    <div className="wrap">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="reveal">{title}</h1>
      <p className="lede">{lede}</p>
      <div className="btn-row">{children}</div>
    </div>
  </section>
);

const ICON_PATHS = [
  <><rect x="4" y="4" width="84" height="54" rx="3" /><path d="M34 68h24M46 58v10" /><path className="fill" stroke="none" d="M20 20l12 11-12 11zM38 40h22v4H38z" /></>,
  <><path d="M4 14h30l6 6h48v48H4z" /><rect className="fill" x="12" y="30" width="62" height="36" rx="3" stroke="none" /></>,
  <><path d="M4 68h22V52H4zM26 68h22V36H26zM48 68h22V20H48z" /><path className="fill" stroke="none" d="m70 2 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" /></>,
  <><circle cx="64" cy="16" r="11" /><path d="M42 68V48c0-8 10-12 22-12s22 4 22 12v20" /><circle className="fill" cx="26" cy="28" r="10" stroke="none" /><path className="fill" stroke="none" d="M4 68V54c0-8 10-12 22-12s22 4 22 12v14z" /></>,
];
export const Features = ({ eyebrow, title, items }: { eyebrow: string; title: string; items: { title: string; text: string }[] }) => (
  <section className="why wrap">
    <SecHead eyebrow={eyebrow} title={title} />
    <div className="cards">
      {items.map((it, i) => (
        <article className="card rise" key={it.title}>
          <svg viewBox="0 0 92 72" fill="none" stroke="#1e8ff0" strokeWidth="1.5">{ICON_PATHS[i % 4]}</svg>
          <h3>{it.title}</h3><p>{it.text}</p>
        </article>
      ))}
    </div>
  </section>
);

export const Timeline = ({ eyebrow, title, lede, steps }: { eyebrow: string; title: string; lede: string; steps: { title: string; text: string; img: string }[] }) =>
  steps.length ? (
    <section className="pad wrap tl">
      <SecHead eyebrow={eyebrow} title={title} lede={lede} center />
      <div className="tl-bar">
        <button className="round prev" aria-label="Previous" style={{ transform: "scaleX(-1)" }}><svg><use href="#arr" /></svg></button>
        <div className="tl-track"><i />{steps.map((_, k) => <button className="tl-dot" key={k} aria-label={`Step ${k + 1}`}><span>{String(k + 1).padStart(2, "0")}</span></button>)}</div>
        <button className="round next" aria-label="Next"><svg><use href="#arr" /></svg></button>
      </div>
      {steps.map((s, k) => (
        <div className="tl-step" key={k}>
          <div><div className="n">{String(k + 1).padStart(2, "0")}</div><h3>{s.title}</h3><p>{s.text}</p></div>
          <img src={U(s.img, 1200)} alt="" />
        </div>
      ))}
    </section>
  ) : null;

export const Faqs = ({ items, eyebrow = "FAQ", title = "Quick answers" }: { items: { q: string; a: string }[]; eyebrow?: string; title?: string }) => (
  <section className="pad wrap">
    <SecHead eyebrow={eyebrow} title={title} center />
    <div className="faqs">{items.map((f) => <details className="faq" key={f.q}><summary>{f.q}</summary><div className="body">{f.a}</div></details>)}</div>
  </section>
);

// Tool logos (Devicon, MIT) in /public/assets/skills; SQL, Analytics and ML use simple brand-blue icons.
const SKILL_LOGOS: Record<string, string> = {
  python: "python", sql: "sql", docker: "docker", kubernetes: "kubernetes", k8s: "kubernetes", aws: "amazonwebservices",
  "amazon web services": "amazonwebservices", jenkins: "jenkins", git: "git", github: "github", linux: "linux",
  analytics: "analytics", "data analytics": "analytics", "machine learning": "machine-learning", ml: "machine-learning",
  pandas: "pandas", numpy: "numpy", "scikit-learn": "scikitlearn", sklearn: "scikitlearn", tensorflow: "tensorflow",
  pytorch: "pytorch", jupyter: "jupyter", matplotlib: "matplotlib", mysql: "mysql", postgresql: "postgresql",
  postgres: "postgresql", mongodb: "mongodb", terraform: "terraform", ansible: "ansible", prometheus: "prometheus",
  grafana: "grafana", "github actions": "githubactions", azure: "azure", "google cloud": "googlecloud", gcp: "googlecloud",
  nginx: "nginx", bash: "bash", "shell scripting": "bash", gitlab: "gitlab", jira: "jira", helm: "helm",
};
export const skillLogo = (name: string) => {
  const f = SKILL_LOGOS[name.trim().toLowerCase()];
  return f ? `/assets/skills/${f}.svg` : null;
};

const Tile = ({ n, hidden }: { n: string; hidden?: boolean }) => {
  const logo = skillLogo(n);
  return <div className={`logo-tile${hidden ? "" : " rise"}${logo ? " has-logo" : ""}`} aria-hidden={hidden || undefined}>{logo ? <img src={logo} alt="" width={72} height={72} loading="lazy" /> : null}<span>{n}</span></div>;
};

// Few skills: a grid. Many: three endless rows, alternating direction (pause on hover; still for reduced motion).
export const Tiles = ({ title, names, eyebrow }: { title: string; names: string[]; eyebrow: string }) => {
  const head = <div className="sec-head"><p className="eyebrow">{eyebrow}</p><h2 className="h-sec reveal">{title}</h2></div>;
  if (names.length < 12) return <section className="pad-s wrap">{head}<div className="team">{names.map((n) => <Tile n={n} key={n} />)}</div></section>;
  const per = Math.ceil(names.length / 3);
  const rows = [0, 1, 2].map((i) => names.slice(i * per, (i + 1) * per)).filter((r) => r.length);
  return (
    <section className="pad-s">
      <div className="wrap">{head}</div>
      <div className="mq-rows">{rows.map((r, i) => (
        <div className={`mq${i % 2 ? " rev" : ""}`} key={i} style={{ ["--mq-time" as string]: `${r.length * 4}s` }}>
          <div className="mq-track">{r.map((n) => <Tile n={n} key={n} />)}{r.map((n) => <Tile n={n} key={`${n}-copy`} hidden />)}</div>
        </div>
      ))}</div>
    </section>
  );
};

export const Cards = ({ eyebrow, title, items, lede }: { eyebrow: string; title: string; lede?: string; items: { h: string; p: string; img?: string | null; href?: string; link?: string }[] }) => (
  <section className="pad wrap">
    <SecHead eyebrow={eyebrow} title={title} lede={lede} />
    <div className="cl3">
      {items.map((c, i) => (
        <article className="c rise" key={c.h} style={{ transitionDelay: `${(i % 3) * 0.1}s` }}>
          {c.img ? <img src={U(c.img, 800)} alt="" /> : <span className="ico">{String(i + 1).padStart(2, "0")}</span>}
          <h3>{c.h}</h3><p>{c.p}</p>
          {c.href ? <a className="more" href={c.href}>{c.link || "Learn more"} →</a> : null}
        </article>
      ))}
    </div>
  </section>
);

export const MediaText = ({ eyebrow, title, paras, img, children }: { eyebrow: string; title: string; paras: string[]; img: string; children?: ReactNode }) => (
  <section className="pad wrap"><div className="mt">
    <div className="pimg"><img data-par src={U(img, 1400)} alt="" /></div>
    <div className="rise"><p className="eyebrow">{eyebrow}</p><h2 className="h-sec">{title}</h2>{paras.map((p) => <p key={p}>{p}</p>)}
      {children ? <div className="btn-row" style={{ marginTop: 24 }}>{children}</div> : null}</div>
  </div></section>
);

export const TextTable = ({ eyebrow, title, children, id }: { eyebrow: string; title: string; children: ReactNode; id?: string }) => (
  <section className="pad wrap" id={id}><div className="tct">
    <div><p className="eyebrow">{eyebrow}</p><h2 className="h-sec reveal">{title}</h2></div>
    <div className="prose rise">{children}</div>
  </div></section>
);

export const Band = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="pad-s wrap"><div className="band rise"><div><h2>{title}</h2><p>{text}</p></div>{children}</div></section>
);

export const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
