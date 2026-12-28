// Portal pages (admin, sales, trainer, manager, student) that don't exist or aren't yours.
export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="card max-w-md text-center">
        <img src="/assets/arka-logo.png" alt="Arka Infotech" className="mx-auto h-8 w-auto" />
        <h1 className="h1 mt-5">Page not found</h1>
        <p className="mt-2 text-slate-600">This page doesn&apos;t exist, or it isn&apos;t available to your account.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3"><a className="btn" href="/login">Go to my dashboard</a><a className="btn-ghost" href="/">Home page</a></div>
      </div>
    </div>
  );
}
