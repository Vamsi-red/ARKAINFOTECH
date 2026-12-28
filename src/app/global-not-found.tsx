import type { Metadata } from "next";
import "./(site)/site.css";
import { jakarta } from "@/lib/fonts";

export const metadata: Metadata = { title: "Page not found | Arka Infotech" };

export default function GlobalNotFound() {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        <section className="ph wrap" style={{ paddingTop: 120 }}>
          <a href="/" aria-label="Arka Infotech home"><img src="/assets/arka-logo.png" alt="Arka Infotech" style={{ height: 34, margin: "0 auto 40px" }} /></a>
          <div className="big404">404</div><h1 style={{ fontSize: 48 }}>Page not found</h1>
          <p className="lede">The page you are looking for has moved or does not exist.</p>
          <div className="btn-row"><a className="btn" href="/">Back home</a><a className="btn ghost" href="/courses">Courses</a></div>
        </section>
      </body>
    </html>
  );
}
