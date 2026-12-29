"use client";
import { useEffect, useRef } from "react";

// Fireworks drawn on a canvas over its parent (the home hero, the New Year offer popup): a rocket climbs with a spark
// trail, bursts with a flash, and its sparks slow, fall and fade. `area` / `narrow` (under 700px wide) are where bursts
// may happen, as [left, right, top, bottom] fractions of the box; pass constants, a new array restarts the show. Pauses off screen and in hidden tabs; never runs when
// motion is turned down (the site's switch or the device setting). New Year only (NewYear.tsx).
type Spark = { x: number; y: number; vx: number; vy: number; a: number; d: number; g: number; f: number; h: number; l: number; w: number; flick?: boolean; rocket?: boolean };
type Area = [number, number, number, number];
const ANYWHERE: Area = [0.1, 0.9, 0.15, 0.5];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export default function Fireworks({ area = ANYWHERE, narrow }: { area?: Area; narrow?: Area }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, box = cv?.parentElement, ctx = cv?.getContext("2d");
    if (!cv || !box || !ctx) return;
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-motion");
    const ps: Spark[] = [];
    let w = 0, h = 0, raf = 0, last = 0, next = 0, seen = false;
    const size = () => { const r = Math.min(2, devicePixelRatio || 1); w = box.clientWidth; h = box.clientHeight; cv.width = w * r; cv.height = h * r; ctx.setTransform(r, 0, 0, r, 0, 0); };

    const launch = () => {
      const [x0, x1, y0, y1] = narrow && w < 700 ? narrow : area;
      const x = rnd(x0, x1) * w, top = rnd(y0, y1) * h, g = 0.06;
      // just enough speed to stop climbing at `top`
      ps.push({ x, y: h, vx: rnd(-0.4, 0.4), vy: -Math.sqrt(2 * g * (h - top)), a: 1, d: 0, g, f: 1, h: 40, l: 75, w: 2, rocket: true });
    };
    const burst = (x: number, y: number) => {
      const big = Math.min(6, Math.max(1.8, Math.max(w, h) / 240));
      // a third of the bursts red, a fifth gold willows that hang and fall, the rest any colour (some two-colour)
      const kind = Math.random(), red = kind < 0.35, willow = kind >= 0.35 && kind < 0.55, two = kind > 0.8, hue = red ? rnd(354, 362) % 360 : rnd(0, 360);
      const n = Math.round(rnd(70, 110) * (big / 3 + 0.4));
      for (let i = 0; i < n; i++) {
        const t = rnd(0, Math.PI * 2), s = Math.sqrt(Math.random()) * big * (willow ? 0.8 : 1);
        ps.push(willow
          ? { x, y, vx: Math.cos(t) * s, vy: Math.sin(t) * s, a: 1, d: rnd(0.006, 0.009), g: 0.03, f: 0.975, h: rnd(36, 46), l: 62, w: 1.8, flick: true }
          : { x, y, vx: Math.cos(t) * s, vy: Math.sin(t) * s, a: 1, d: rnd(0.011, 0.018), g: 0.035, f: 0.962, h: two && i % 2 ? (hue + 150) % 360 : red ? hue + rnd(-4, 4) : hue + rnd(-12, 12), l: red ? rnd(50, 60) : rnd(58, 70), w: 2, flick: Math.random() < 0.3 });
      }
      const fl = ctx.createRadialGradient(x, y, 0, x, y, big * 22);
      fl.addColorStop(0, `hsla(${willow ? 42 : hue},100%,85%,.45)`); fl.addColorStop(1, "hsla(0,0%,0%,0)");
      ctx.fillStyle = fl; ctx.fillRect(x - big * 22, y - big * 22, big * 44, big * 44);
    };

    const tick = (t: number) => {
      raf = 0;
      if (!seen || document.hidden || calm()) { ctx.clearRect(0, 0, w, h); ps.length = 0; return; }
      const dt = last ? Math.min(3, (t - last) / 16.7) : 1;
      last = t;
      if (t > next) { launch(); if (Math.random() < 0.2) launch(); next = t + rnd(800, 1800); }
      // fade what was drawn last frame, leaving the page behind visible: the sparks get their trails from this
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, 0.13 * dt)})`;
      ctx.fillRect(0, 0, w, h);
      if (!ps.length) ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i], ox = p.x, oy = p.y, f = Math.pow(p.f, dt);
        p.vx *= f; p.vy = p.vy * f + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a -= p.d * dt;
        if (p.rocket) {
          if (p.vy >= 0) { ps.splice(i, 1); burst(p.x, p.y); continue; }
          ps.push({ x: p.x, y: p.y, vx: rnd(-0.3, 0.3), vy: rnd(0, 0.6), a: 0.7, d: rnd(0.03, 0.05), g: 0.02, f: 0.95, h: 38, l: 65, w: 1.2, flick: true });
        }
        if (p.a <= 0) { ps.splice(i, 1); continue; }
        ctx.strokeStyle = `hsla(${p.h},100%,${p.l}%,${p.flick ? p.a * rnd(0.35, 1) : p.a})`;
        ctx.lineWidth = p.w;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf && seen && !document.hidden && !calm()) { last = 0; raf = requestAnimationFrame(tick); } };

    size();
    const ro = new ResizeObserver(size); ro.observe(box);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; start(); }); io.observe(box);
    document.addEventListener("visibilitychange", start);
    // ponytail: turning the site's motion switch back on restarts the show on the next scroll into view or reload
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", start); };
  }, [area, narrow]);
  return <canvas ref={ref} className="fw" aria-hidden="true" />;
}
