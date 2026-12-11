"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="h1">Something went wrong</h1>
      <p className="muted mt-2">Please try again. Your data is safe.</p>
      <div className="mt-6 flex justify-center gap-3"><button className="btn" onClick={reset}>Try again</button><a className="btn-ghost" href="/">Website</a></div>
    </div>
  );
}
