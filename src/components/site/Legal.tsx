import { Band, Crumbs, PageHead } from "./ui";

export default function Legal({ title, lede, items, foot }: { title: string; lede: string; items: { title: string; text: string }[]; foot: [string, string] }) {
  return (
    <>
      <Crumbs items={[[title]]} />
      <PageHead eyebrow="Last updated: December 2026" title={title} lede={lede} />
      <section className="pad-s wrap"><div className="prose" style={{ maxWidth: 780, margin: "0 auto" }}>
        {items.map((it, i) => <div key={it.title}><h2>{i + 1}. {it.title}</h2><p>{it.text}</p></div>)}
      </div></section>
      <Band title={foot[0]} text={foot[1]}><div className="btn-row"><a className="btn y" href="/courses">Courses</a><a className="btn white" href="/contact">Contact</a></div></Band>
    </>
  );
}
