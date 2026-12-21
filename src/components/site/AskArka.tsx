"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { trackEvent as track } from "@/lib/analytics";

export type Kb = {
  courses: { title: string; href: string; fee: string; was: string; mode: string; duration: string; track: string; summary: string }[];
  tracks: { name: string; href: string }[];
  batches: { course: string; href: string; name: string; starts: string; left: number | null }[];
  faqs: { q: string; a: string }[];
  placements: { count: number; companies: string[] };
  contact: { phone: string; whatsapp: string; email: string; location: string };
};
type Link = { label: string; href: string };
type Msg = { from: "bot" | "me"; text: string; links?: Link[] };

// ponytail: keyword matching, no AI. Swap answer() for an API call if AI answers are wanted later.
const STOP = new Set("a an the is are am i me my you your we our to of in on for and or what how when where which who do does can could will would should it its this that there any about with please tell want need know course courses arka".split(" "));
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9₹ ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
const has = (q: string, ...keys: string[]) => keys.some((k) => new RegExp(`\\b${k}`, "i").test(q));
// share of the question's words found in a text (with simple prefix match, so "pay" finds "payment")
const score = (qw: string[], text: string) => { const tw = words(text); return qw.length ? qw.filter((w) => tw.some((t) => t.startsWith(w) || w.startsWith(t) && t.length > 3)).length / qw.length : 0; };

function answer(q: string, kb: Kb): Msg {
  const qw = words(q), wa = { label: "Chat on WhatsApp", href: `https://wa.me/${kb.contact.whatsapp}?text=${encodeURIComponent(`Hi Arka Infotech, ${q}`)}` };
  // courses the question names: the best-scoring ones ("devops" → both DevOps courses, "devops mentor" → one)
  const scored = kb.courses.map((c) => ({ c, s: score(qw, `${c.title} ${c.track}`) })), best = Math.max(0, ...scored.map((x) => x.s));
  const named = best > 0 ? scored.filter((x) => x.s === best).map((x) => x.c) : [];
  const picked = named.length === 1 ? named[0] : null;
  const inTrack = (list: Kb["courses"]) => named.length ? named : list;
  // a question that is (almost) word for word one of the FAQs
  const faqQ = kb.faqs.map((f) => ({ f, s: score(qw, f.q) })).sort((a, b) => b.s - a.s)[0];
  if (faqQ && faqQ.s >= 0.75 && words(faqQ.f.q).length <= qw.length + 2) return { from: "bot", text: faqQ.f.a, links: [{ label: "All FAQs", href: "/faqs" }] };

  if (has(q, "fee", "price", "cost", "how much", "pay", "emi", "instal", "discount", "offer", "₹", "rs")) {
    const list = picked ? [picked] : inTrack(kb.courses);
    return { from: "bot", text: list.map((c) => `${c.title}: ${c.fee}${c.was ? ` (was ${c.was})` : ""}`).join("\n") + "\n\nYou can pay online at checkout, or in parts. Ask us about instalments.", links: [...list.slice(0, 3).map((c) => ({ label: c.title, href: c.href })), wa] };
  }
  if (has(q, "batch", "start", "date", "when", "join", "next", "seat", "timing", "schedule")) {
    const list = named.length ? kb.batches.filter((b) => named.some((c) => c.title === b.course)) : kb.batches;
    if (!list.length) return { from: "bot", text: `No upcoming batch is listed${named.length ? ` for ${named.map((c) => c.title).join(" or ")}` : ""} right now. Message us and we'll tell you the next start date.`, links: [wa] };
    return { from: "bot", text: "Upcoming batches:\n" + list.slice(0, 5).map((b) => `${b.course}: ${b.name}, starts ${b.starts}${b.left === 0 ? " (full: join the waitlist on the course page)" : b.left !== null ? ` (${b.left} seat${b.left === 1 ? "" : "s"} left)` : ""}`).join("\n"), links: [...[...new Map(list.slice(0, 5).map((b) => [b.href, { label: b.course, href: b.href }])).values()].slice(0, 3), wa] };
  }
  if (has(q, "placement", "placed", "job", "salary", "intern", "compan", "hire", "career")) {
    const p = kb.placements;
    return { from: "bot", text: p.count ? `${p.count === 1 ? "1 of our students has" : `${p.count} of our students have`} been placed in jobs and internships, at companies like ${p.companies.join(", ")}. Every course includes internship guidance.` : "Every course includes live projects and internship guidance to help you get job-ready.", links: [...(p.count ? [{ label: "See placements", href: "/placements" }] : []), wa] };
  }
  if (has(q, "syllabus", "brochure", "module", "topic", "curriculum", "learn", "cover", "teach")) {
    const list = picked ? [picked] : inTrack(kb.courses).slice(0, 4);
    return { from: "bot", text: picked ? `${picked.title}: ${picked.summary}${picked.duration ? ` Duration: ${picked.duration}.` : ""}\nOpen the course page to see every module and download the brochure.` : "Each course page lists every module and has a brochure to download. Which one are you interested in?", links: list.map((c) => ({ label: c.title, href: c.href })) };
  }
  if (has(q, "contact", "call", "phone", "number", "whatsapp", "email", "mail", "address", "location", "where", "office", "visit", "talk", "human", "counsel")) {
    return { from: "bot", text: `Phone / WhatsApp: ${kb.contact.phone}\nEmail: ${kb.contact.email}${kb.contact.location ? `\nLocation: ${kb.contact.location}` : ""}`, links: [wa, { label: "Send an enquiry", href: "/contact" }] };
  }
  if (has(q, "differen", "self", "mentor", "live class", "mode", "vs", "which")) {
    const f = kb.faqs.find((f) => /mentor/i.test(f.q));
    if (f) return { from: "bot", text: f.a, links: [{ label: "Self-paced courses", href: "/courses?mode=Self-Paced" }, { label: "Mentor-led courses", href: "/courses?mode=Mentor-Led" }] };
  }
  const track = kb.tracks.find((t) => score(qw, t.name) >= 0.5 && words(t.name).length >= qw.length);
  if (track) return { from: "bot", text: `Here's everything in ${track.name}:`, links: [{ label: track.name, href: track.href }, ...kb.courses.filter((c) => c.track === track.name).map((c) => ({ label: c.title, href: c.href }))] };
  const faq = kb.faqs.map((f) => ({ f, s: score(qw, `${f.q} ${f.q} ${f.a}`) })).sort((a, b) => b.s - a.s)[0];
  if (faq && faq.s >= 0.5) return { from: "bot", text: faq.f.a, links: [{ label: "All FAQs", href: "/faqs" }] };
  if (picked) return { from: "bot", text: `${picked.title} (${picked.mode}): ${picked.summary} Fee ${picked.fee}${picked.duration ? `, ${picked.duration}` : ""}.`, links: [{ label: "Open course", href: picked.href }, wa] };
  if (named.length) return { from: "bot", text: "These courses match:", links: named.map((c) => ({ label: c.title, href: c.href })) };
  if (has(q, "blog", "article", "roadmap", "guide")) return { from: "bot", text: "Our blog has career guides and roadmaps.", links: [{ label: "Read the blog", href: "/blog" }] };
  if (/about (us|arka|the (company|institute))|who are you|trainer|faculty/i.test(q)) return { from: "bot", text: "Learn about Arka Infotech and our trainers here.", links: [{ label: "About us", href: "/about" }] };
  if (has(q, "hi", "hello", "hey", "namaste")) return { from: "bot", text: "Hello! Ask me about courses, fees, batches or placements, or pick a topic below." };
  if (has(q, "thank", "ok", "great", "bye")) return { from: "bot", text: "Happy to help. Message us on WhatsApp anytime.", links: [wa] };
  return { from: "bot", text: "I'm not sure about that one. Our team can answer it quickly on WhatsApp, or you can search the site.", links: [wa, { label: "Search the site", href: `/search?q=${encodeURIComponent(q)}` }] };
}

// A typed reply that looks like a name ("Priya", "my name is Rahul Kumar"), when we don't know the visitor's name yet.
const nameIn = (t: string) => {
  const n = t.replace(/^(hi|hello|hey)?[,! ]*(my name is|my name's|i am|i'm|this is|name)\s*[:-]?\s*/i, "").trim();
  if (!/^[a-z][a-z.' -]{1,40}$/i.test(n) || n.split(/\s+/).length > 3 || n.toLowerCase().split(/\s+/).some((w) => STOP.has(w)) || has(n, "hi", "hello", "hey", "namaste", "fee", "batch", "course", "placement", "thank", "ok", "yes", "no")) return "";
  const first = n.split(/\s+/)[0];
  return first[0].toUpperCase() + first.slice(1).toLowerCase();
};
const KEY = "arka_name"; // ponytail: the visitor's first name stays in their own browser only, never sent anywhere
const noop = () => () => {};
const hello = (n: string) => `Hello ${n}! 👋 I'm Arka Bot. Ask me anything about our courses, fees, batches or placements.`;

function Robot() {
  return (
    <svg className="bot" viewBox="0 0 64 64" aria-hidden="true">
      <line x1="32" y1="5" x2="32" y2="13" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /><circle className="bot-light" cx="32" cy="5" r="3.5" fill="#ffd23f" />
      <rect x="8" y="22" width="5" height="11" rx="2.5" fill="#cfe0ff" /><rect x="51" y="22" width="5" height="11" rx="2.5" fill="#cfe0ff" />
      <rect x="12" y="12" width="40" height="31" rx="11" fill="#fff" />
      <rect x="17" y="18" width="30" height="19" rx="8" fill="#0b1f73" />
      <circle className="bot-eye" cx="26" cy="26.5" r="3.4" fill="#5ee0ff" /><circle className="bot-eye" cx="38" cy="26.5" r="3.4" fill="#5ee0ff" />
      <path d="M27 31.5q5 4 10 0" fill="none" stroke="#5ee0ff" strokeWidth="2" strokeLinecap="round" />
      <rect x="21" y="45" width="22" height="15" rx="6" fill="#fff" /><circle cx="32" cy="52.5" r="3" fill="#ff5a7a" />
      <path className="bot-arm" d="M43 49l9-8" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><path d="M21 49l-7 6" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export default function AskArka({ kb, name: signedIn }: { kb: Kb; name: string }) {
  const [open, setOpen] = useState(false);
  const saved = useSyncExternalStore(noop, () => localStorage.getItem(KEY) ?? "", () => "");
  const [typed, setTyped] = useState("");
  const name = signedIn || typed || saved;
  const known = signedIn || (!typed && saved); // known before this chat: greet by name, else ask for it
  const [later, setMsgs] = useState<Msg[]>([]);
  const msgs: Msg[] = [{ from: "bot", text: known ? hello(known) : "Hello! 👋 I'm Arka Bot. What's your name?" }, ...later];
  const [q, setQ] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [later, open]);
  const sent = useRef(0);
  const toggle = (to: boolean) => setOpen((o) => { if (o !== to) track(to ? "chat_open" : "chat_close", { message_count: sent.current }); return to; });
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && toggle(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  const ask = (text: string, chip = false) => {
    const t = text.trim().slice(0, 300); if (!t) return;
    const n = !name && !chip ? nameIn(t) : "";
    if (n) { localStorage.setItem(KEY, n); setTyped(n); }
    const a = n ? { from: "bot" as const, text: hello(n) } : answer(t, kb);
    // the question itself is not sent (it may hold a name or number); only whether it was a button and whether we could answer
    sent.current++;
    track("chat_message_sent", { message_count: sent.current, via: chip ? "button" : "typed", answered: !a.text.startsWith("I'm not sure"), topic: chip ? t : "" });
    setMsgs((m) => [...m, { from: "me", text: t }, a]); setQ("");
  };
  const chips = ["Courses and fees", "Next batch dates", "Placements", "Self-paced vs mentor-led", "Talk to someone"];

  return (
    <>
      <button className="ask-fab" onClick={() => toggle(!open)} aria-expanded={open} aria-controls="ask-arka" aria-label={open ? "Close Arka Bot" : "Ask Arka Bot"}>
        <Robot />{open ? null : <span className="ask-hi" aria-hidden="true">Hello {name || "there"}! 👋</span>}
      </button>
      {open ? (
        <section id="ask-arka" className="ask-box" role="dialog" aria-label="Arka Bot helper">
          <header><b>🤖 Arka Bot</b><span>{name ? `Hi ${name}, instant answers from our website` : "Instant answers from our website"}</span><button onClick={() => toggle(false)} aria-label="Close helper">✕</button></header>
          <div className="ask-log" aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={`ask-msg ${m.from}`}><p>{m.text}</p>
                {m.links?.length ? <div className="ask-links">{m.links.map((l) => <a key={l.href + l.label} href={l.href} onClick={() => track("chat_cta_click", { cta: l.label })} {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{l.label} →</a>)}</div> : null}
              </div>))}
            <div ref={end} />
          </div>
          <div className="ask-chips">{chips.map((c) => <button key={c} onClick={() => ask(c, true)}>{c}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); ask(q); }}>
            <input data-clarity-mask="true" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type your question…" aria-label="Your question" maxLength={300} />
            <button aria-label="Send">➤</button>
          </form>
        </section>
      ) : null}
    </>
  );
}
