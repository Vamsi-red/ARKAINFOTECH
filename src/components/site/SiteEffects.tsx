"use client";
import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";

// The animations and widgets of the original static Arka site, run once per page load.
// Public pages use plain <a> links (full page loads), exactly like the static site did.
declare global { interface Window { __arkaInit?: boolean } }

export default function SiteEffects() {
  useEffect(() => {
    if (window.__arkaInit) return; // React dev mode runs effects twice
    window.__arkaInit = true;
    init();
  }, []);
  return null;
}

function init() {
  const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
  const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
  const body = document.body;

  /* ---------- header widgets: menu card, accessibility panel, inline search ---------- */
  const burger = $(".burger")!, menu = $(".menu")!;
  const closeAll = (except?: string) => {
    if (except !== "menu") {
      body.classList.remove("menu-open"); burger.setAttribute("aria-expanded", "false"); menu.classList.remove("has-panel");
      $$(".ri").forEach((r) => r.classList.remove("on")); $$(".mpanel").forEach((p) => p.classList.remove("on"));
    }
    if (except !== "a11y") { body.classList.remove("a11y-open"); $(".a11y-btn")?.setAttribute("aria-expanded", "false"); }
    if (except !== "search") { body.classList.remove("search-open"); $(".search-btn")?.setAttribute("aria-expanded", "false"); }
  };
  burger.onclick = () => {
    const open = !body.classList.contains("menu-open");
    closeAll("menu"); body.classList.toggle("menu-open", open); burger.setAttribute("aria-expanded", String(open));
    if (!open) closeAll();
  };
  const showPanel = (id: string) => {
    $$(".ri").forEach((r) => r.classList.toggle("on", r.dataset.panel === id));
    $$(".mpanel").forEach((p) => p.classList.toggle("on", p.id === id));
    menu.classList.add("has-panel");
  };
  $$(".ri").forEach((r) => (r.onclick = () => {
    if (r.classList.contains("on") && matchMedia("(min-width:901px)").matches) { menu.classList.remove("has-panel"); r.classList.remove("on"); }
    else showPanel(r.dataset.panel!);
  }));
  $$(".mpanel .back").forEach((b) => (b.onclick = () => { menu.classList.remove("has-panel"); $$(".ri").forEach((r) => r.classList.remove("on")); }));
  $(".scrim")!.onclick = () => closeAll();
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
  $$(".menu a").forEach((a) => a.addEventListener("click", () => closeAll()));

  // accessibility: prefs stored in localStorage, applied as classes on <html> (head script applies them before paint)
  const a11yBtn = $(".a11y-btn")!, root = document.documentElement;
  let prefs: Record<string, number | boolean> = {};
  try { prefs = JSON.parse(localStorage.getItem("a11y") || "{}"); } catch {}
  const size = () => Number(prefs.size || 0);
  const applyA11y = () => {
    ["dyslexic", "contrast", "motion"].forEach((k) => root.classList.toggle("a11y-" + k, !!prefs[k]));
    root.style.setProperty("--zoom", String(1 + size() * 0.1));
    $$<HTMLInputElement>("[data-a11y]").forEach((c) => (c.checked = !!prefs[c.dataset.a11y!]));
    $<HTMLButtonElement>('[data-size="1"]')!.disabled = size() >= 4;
    $<HTMLButtonElement>('[data-size="-1"]')!.disabled = size() <= 0;
    localStorage.setItem("a11y", JSON.stringify(prefs));
  };
  a11yBtn.onclick = () => {
    const open = !body.classList.contains("a11y-open");
    closeAll("a11y"); body.classList.toggle("a11y-open", open); a11yBtn.setAttribute("aria-expanded", String(open));
  };
  $(".a11y-x")!.onclick = () => closeAll();
  $$<HTMLInputElement>("[data-a11y]").forEach((c) => (c.onchange = () => { prefs[c.dataset.a11y!] = c.checked; applyA11y(); }));
  $$("[data-size]").forEach((b) => (b.onclick = () => { prefs.size = Math.max(0, Math.min(4, size() + Number(b.dataset.size))); applyA11y(); }));
  $(".a11y-reset")!.onclick = () => { prefs = {}; applyA11y(); };
  document.addEventListener("click", (e) => {
    if (body.classList.contains("a11y-open") && !(e.target as Element).closest(".a11y,.a11y-btn")) closeAll();
  });
  applyA11y();

  // inline search in the header
  const sBtn = $(".search-btn")!, sInput = $<HTMLInputElement>(".hsearch input")!;
  sBtn.onclick = () => { closeAll("search"); body.classList.add("search-open"); sBtn.setAttribute("aria-expanded", "true"); setTimeout(() => sInput.focus(), 200); };
  $(".hs-close")!.onclick = () => { closeAll(); sBtn.focus(); };
  $<HTMLFormElement>(".hsearch")!.onsubmit = (e) => { if (!sInput.value.trim()) { e.preventDefault(); sInput.focus(); } };

  /* ---------- header: logo collapse, hide on scroll down, parallax, reading progress ---------- */
  let lastY = 0;
  const hdr = $(".hdr")!, prog = $(".progress");
  const onScroll = () => {
    const y = scrollY;
    body.classList.toggle("scrolled", y > 80);
    const hide = y > lastY && y > 400 && !body.classList.contains("menu-open");
    hdr.classList.toggle("hide", hide); body.classList.toggle("hdr-hidden", hide);
    lastY = y;
    // ponytail: plain scroll handler, fine for a handful of images per page
    $$("[data-par]").forEach((img) => {
      const r = img.parentElement!.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      img.style.transform = `translateY(${(r.top + r.height / 2 - innerHeight / 2) * -0.12}px)`;
    });
    if (prog) prog.style.width = Math.min(100, (y / (document.body.scrollHeight - innerHeight)) * 100) + "%";
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  /* ---------- "Recognised by": logos stacked in the middle spread out as the row scrolls in (CSS reads --p) ---------- */
  const recog = $(".recog-row");
  if (recog) {
    const spread = () => { const top = recog.getBoundingClientRect().top; recog.style.setProperty("--p", Math.min(1, Math.max(0, (innerHeight - top) / (innerHeight * 0.6))).toFixed(3)); };
    addEventListener("scroll", spread, { passive: true }); addEventListener("resize", spread); spread();
  }

  /* ---------- home hero slider ---------- */
  const hero = $(".hero");
  if (hero) {
    const slides = $$(".slide", hero), tabs = $$(".tab", hero), off = slides.length - tabs.length; // leading slides with no tab (the intro)
    let cur = 0, timer: ReturnType<typeof setTimeout>;
    const go = (i: number) => {
      cur = (i + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle("on", k === cur));
      tabs.forEach((t, k) => { t.classList.remove("on"); void t.offsetWidth; t.classList.toggle("on", k + off === cur); t.setAttribute("aria-checked", String(k + off === cur)); });
      clearTimeout(timer); timer = setTimeout(() => go(cur + 1), 7000);
    };
    tabs.forEach((t, k) => (t.onclick = () => go(k + off)));
    go(Math.max(0, slides.findIndex((s) => s.classList.contains("on"))));
  }

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.2 });
  $$(".reveal,.rise,.stat").forEach((el) => io.observe(el));

  /* ---------- odometer stats ---------- */
  $$(".num").forEach((n) => [...(n.dataset.v ?? "")].forEach((ch) => {
    if (!/\d/.test(ch)) { n.insertAdjacentHTML("beforeend", `<span class="static">${ch}</span>`); return; }
    const col = document.createElement("span"); col.className = "col"; col.dataset.d = ch;
    col.innerHTML = Array.from({ length: 20 }, (_, k) => `<span>${k % 10}</span>`).join(""); n.append(col);
  }));
  const so = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    $$(".col", e.target).forEach((c, k) => { c.style.transitionDelay = k * 0.12 + "s"; c.style.transform = `translateY(-${(10 + Number(c.dataset.d)) * 1.2}em)`; });
    so.unobserve(e.target);
  }), { threshold: 0.5 });
  $$(".stat").forEach((s) => so.observe(s));

  /* ---------- testimonial carousels ---------- */
  $$(".testi").forEach((sec) => {
    const rail = $(".rail", sec)!, q = $$(".quote", sec), bar = $(".track-line i", sec)!;
    const prev = $<HTMLButtonElement>(".prev", sec)!, next = $<HTMLButtonElement>(".next", sec)!;
    if (!q.length) return;
    let i = 0;
    const to = (n: number) => {
      i = Math.max(0, Math.min(q.length - 1, n));
      rail.style.transform = `translateX(-${q[i].offsetLeft - q[0].offsetLeft}px)`;
      bar.style.width = 100 / q.length + "%"; bar.style.left = (i * 100) / q.length + "%";
      prev.disabled = i === 0; next.disabled = i === q.length - 1;
    };
    prev.onclick = () => to(i - 1); next.onclick = () => to(i + 1);
    let sx: number | null = null;
    rail.onpointerdown = (e) => (sx = e.clientX);
    addEventListener("pointerup", (e) => { if (sx === null) return; const d = e.clientX - sx; if (Math.abs(d) > 50) to(i + (d < 0 ? 1 : -1)); sx = null; });
    addEventListener("resize", () => to(i)); to(0);
  });

  /* ---------- timeline stepper ---------- */
  $$(".tl").forEach((tl) => {
    const steps = $$(".tl-step", tl), dots = $$(".tl-dot", tl), fill = $(".tl-track i", tl)!;
    const prev = $<HTMLButtonElement>(".prev", tl)!, next = $<HTMLButtonElement>(".next", tl)!;
    let i = 0;
    const to = (n: number) => {
      i = Math.max(0, Math.min(steps.length - 1, n));
      steps.forEach((s, k) => s.classList.toggle("on", k === i)); dots.forEach((d, k) => d.classList.toggle("on", k <= i));
      fill.style.width = (steps.length > 1 ? (i / (steps.length - 1)) * 100 : 0) + "%";
      prev.disabled = i === 0; next.disabled = i === steps.length - 1;
    };
    dots.forEach((d, k) => (d.onclick = () => to(k))); prev.onclick = () => to(i - 1); next.onclick = () => to(i + 1); to(0);
  });

  /* ---------- course filters ---------- */
  $$(".cpd-layout").forEach((box) => {
    const q = $<HTMLInputElement>(".search-in input", box)!, items = $$(".cpd", box), count = $(".count", box)!;
    const params = new URLSearchParams(location.search);
    for (const k of ["track", "mode"]) { const v = params.get(k); if (v) $$<HTMLInputElement>(`input[value="${CSS.escape(v)}"]`, box).forEach((c) => (c.checked = true)); }
    const br = params.get("branch"); if (br) $$<HTMLInputElement>(`input[data-branch="${CSS.escape(br)}"]`, box).forEach((c) => (c.checked = true));
    if (params.get("q")) q.value = params.get("q")!;
    const render = () => {
      const areas = $$<HTMLInputElement>("input[name=area]:checked", box).map((c) => c.value);
      const types = $$<HTMLInputElement>("input[name=type]:checked", box).map((c) => c.value);
      const t = q.value.trim().toLowerCase();
      let n = 0;
      items.forEach((it) => {
        const show = (!areas.length || areas.includes(it.dataset.area!)) && (!types.length || types.includes(it.dataset.type!)) && (!t || it.textContent!.toLowerCase().includes(t));
        it.hidden = !show; n += Number(show);
      });
      count.textContent = n + (n === 1 ? " course" : " courses");
    };
    box.addEventListener("input", render); render();
  });

  /* ---------- site search ---------- */
  const results = $(".results");
  if (results) {
    const input = $<HTMLInputElement>("#q")!;
    input.value = new URLSearchParams(location.search).get("s") || "";
    const idx: { u: string; t: string; d: string }[] = JSON.parse(results.dataset.index ?? "[]");
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const run = () => {
      // forgiving match: "fullstack", "full-stack" and "Full Stack" all find Full Stack; every word must appear, any order
      const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "");
      const t = input.value.trim().toLowerCase();
      const words = t.split(/[^a-z0-9]+/).filter(Boolean);
      const hits = t ? idx.filter((p) => { const hay = flat(p.t + " " + p.d); return hay.includes(flat(t)) || (words.length > 0 && words.every((w) => hay.includes(w))); }) : [];
      $("#rc")!.textContent = t ? `${hits.length} result${hits.length === 1 ? "" : "s"} for “${input.value}”` : "Type to search every page";
      results.innerHTML = hits.slice(0, 60).map((p) => `<a href="${esc(p.u)}"><b>${esc(p.t)}</b><small>${esc(p.d)}</small></a>`).join("");
    };
    // GA4 "search": once on arrival with ?s=, then after the visitor stops typing for 1.2 s
    let timer: ReturnType<typeof setTimeout> | undefined;
    const report = () => { const term = input.value.trim(); if (term.length > 1) trackEvent("search", { search_term: term.slice(0, 100), results: results.children.length }); };
    input.oninput = () => { run(); clearTimeout(timer); timer = setTimeout(report, 1200); };
    run(); report();
  }
}
