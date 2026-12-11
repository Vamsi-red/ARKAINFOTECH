"use client";

// Last-resort error page (when a root layout itself fails).
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#f4f7fc", color: "#0b1640" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 28 }}>Arka Infotech is having a moment</h1>
          <p>Please try again. For urgent help, WhatsApp 8688872742.</p>
          <button onClick={reset} style={{ background: "#0b1f73", color: "#fff", border: 0, borderRadius: 8, padding: "12px 18px", fontSize: 15, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
