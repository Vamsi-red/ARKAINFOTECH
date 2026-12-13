import TrackOnMount from "@/components/TrackOnMount";

export default function NotFound() {
  return (
    <section className="ph wrap" style={{ paddingTop: 160 }}>
      <title>Page not found | Arka Infotech</title>
      <TrackOnMount event="error_404" withPath />
      <div className="big404">404</div><h1 className="reveal" style={{ fontSize: 48 }}>Page not found</h1>
      <p className="lede">The page you are looking for has moved or does not exist.</p>
      <div className="btn-row"><a className="btn" href="/">Back home</a><a className="btn ghost" href="/courses">Courses</a></div>
    </section>
  );
}
