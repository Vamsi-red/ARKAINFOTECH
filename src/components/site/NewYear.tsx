// New Year look on the public site from 26 Dec 2026 to 7 Jan 2027 (India time); it switches itself off after.
// A countdown to midnight on 1 Jan in the top bar (NewYearCountdown, from Chrome Header), fireworks over the home hero
// (page.tsx) and a night sky with fireworks on the offer popup (OfferPopupSlot). Fireworks: Fireworks.tsx.
// Styles: the New Year block at the end of site.css.
// ponytail: date-gated; after 7 Jan 2027 delete this file, NewYearCountdown.tsx, Fireworks.tsx, that css block and their uses.
export const isNewYear = () => { const d = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); return d >= "2026-12-26" && d <= "2027-01-07"; };
