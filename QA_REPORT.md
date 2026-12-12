# Arka Infotech platform: QA report

Date: 12 Dec 2026 · Scope: whole codebase (`~/arka-platform`, commit `f4d95a4`) · Environments: local copy (Docker Supabase + `next dev`, port 3245) for all write tests; live sites (`arka-infotech-cyan.vercel.app`, `arka-infotech.vercel.app`) for read-only checks.

## 1. Summary

| Item | Result |
|---|---|
| Files inspected | 228 source files (224 TS/TSX, ~9,550 lines), 17 SQL migrations, `next.config.ts`, `vercel.json`, `proxy.ts`, storage buckets, 100+ database policies |
| Modules tested | 22 (see section 3) |
| Findings | 9 (8 bugs + 1 performance) |
| Critical | 0 |
| High | 1 |
| Medium | 3 |
| Low | 5 |
| Security issues | 3 (BUG-01, BUG-02, BUG-03) |
| Performance issues | 1 fixed (PERF-01), 3 recommendations |
| Fixed and re-verified | 9 of 9 |
| Remaining open bugs | 0 known; see "Not tested" and "Recommendations" |
| Build | Pass (`next build`, 75 pages, from a clean checkout) |
| Type check / lint | Pass / Pass (0 problems) |
| Production readiness | Ready for launch **once the 4 blockers in section 8 are done** (payments keys, email domain, Supabase sign-in address, Vercel plan) |

## 2. Findings

| ID | Severity | Module | File(s) | Description | Root cause | Fix | Verified |
|---|---|---|---|---|---|---|---|
| BUG-04 | High | Public course page | `src/app/(site)/courses/[slug]/page.tsx` | Every course page failed hydration ("server rendered HTML didn't match the client"); React re-rendered the page in the browser. | The "Download brochure" button (which contains a `<dialog>` with a `<form>`) was wrapped in a `<p>`. A `<p>` can't contain block elements, so the browser restructured the HTML. | Wrapper changed to `<div>`. | Yes: course page console now has no hydration or nesting errors. |
| BUG-06 | Medium | Blog, courses | `src/app/actions/posts.ts`, `src/app/actions/admin.ts` | Saving a post or course whose web address (slug) was already used failed and reloaded an empty form: the whole article was lost. | Server actions redirect on error, so the form reloads without what was typed; a slug clash was a common, avoidable error. | New `src/lib/slug.ts` picks a free address (`-2`, `-3`…) and the save succeeds with a note ("…was taken, so it's /blog/x-2"). Re-saving keeps the address. | Yes: duplicate slug saved as `qa-draft-post-2`, content kept; re-save kept the slug. |
| BUG-07 | Medium | All signed-in areas | `src/proxy.ts` | With an expired session, submitting any form showed "An unexpected response was received from the server" instead of going to sign-in. (Nothing was saved.) | The route guard redirected the form's server-action POST to the login HTML page, which the client can't parse. | Server-action POSTs are no longer redirected by the guard; each action's own check redirects properly (all 71 actions have one). | Yes: admin form and student profile form both land on `/login?next=…`; nothing saved. |
| BUG-02 | Medium (security) | File uploads | storage bucket `public-media`; `supabase/migrations/20261224000000_qa_fixes.sql` | Staff could upload HTML pages and JavaScript to the public file store (served from the Supabase domain), enabling phishing or script pages under the project's domain. | Bucket had no allowed file types. | Bucket now accepts PNG, JPEG, WebP, AVIF, GIF, SVG and PDF only (applied locally and live). | Yes: HTML and JS rejected (415 "invalid mime type"); PNG, SVG, PDF still upload. |
| BUG-01 | Low (data integrity) | Accounts, reports | `guard_profile_role()` trigger | A student could change their own `signup_channel` (where they came from) via the database API, skewing source reports. Role and admin flags were already protected. | Row policy allows students to update their own profile row; the guard trigger didn't cover this column. | Trigger now keeps `signup_channel` once set (first-time setting after sign-up still works). | Yes: attack re-run, value unchanged. |
| BUG-03 | Low (robustness) | Database access | access helper functions | Some requests from visitors (e.g. listing public files, reading course materials) failed with "permission denied for function trains_batch" instead of returning nothing. | Policies evaluate `trains_batch`/`in_batch`/`is_counsellor`/`is_team`, which visitors weren't allowed to execute. | Visitors may execute them (they return false for visitors). | Yes: visitor requests now return 200 with no rows; access matrix unchanged otherwise. |
| BUG-05 | Low | All forms | `src/lib/zod-friendly.ts` (+ 7 action files) | Long inputs produced raw technical errors such as "Too big: expected string to have <=2000 characters". | Validation rules without a custom message fell back to the library's English. | One app-wide plain-English fallback; messages written on a rule still take priority. | Yes: "Please keep this to 2000 characters or fewer." |
| BUG-08 | Low | Blog/course editors, offer pop-up | `EditPost.tsx`, `CourseForm.tsx`, `OfferPopup.tsx` | Browser logged "Pattern attribute value … is not a valid regular expression"; the slug and phone format hints were ignored. | Unescaped `-` inside a character class is invalid in the `v`-flag regex browsers now use for `pattern`. | Escaped (`[a-z0-9\-]+`, `[0-9+ \-]{10,15}`). | Yes: both patterns compile with the `v` flag; no console error. |
| PERF-01 | Low (performance) | Leads, payments, referrals | `20261224000000_qa_fixes.sql` | Lookups run on every form submit, CSV import, checkout visit and report had no index (enquiry phone/student/course+source, payments status/course, referrals by referrer). | Missing indexes. | 6 indexes added (local and live). | Yes: migration applied; queries unchanged. |

## 3. Modules tested and how

| Module | What was tested | Result |
|---|---|---|
| Public site (19 routes) | Status codes, console errors, sitemap/robots, search, 404s for unknown courses/posts | Pass (after BUG-04) |
| Enquiry form | Empty, bad email, bad phone, 1-char name, 2,500-char message, browser validation bypassed, values kept after error, XSS payload, SQL text, 3 rapid submits | Pass (after BUG-05); 1 row from 3 submits; payload stored as text and shown escaped in admin, search, CSV |
| Bot check (Turnstile) | Submit without token refused; Cloudflare test keys pass | Pass |
| Sign-in / sign-up / reset | Wrong password message, safe redirects (`//evil.com`, `https://evil.com` ignored), expired session | Pass (after BUG-07) |
| Student portal | Profile (empty, bad phone, 500-char name), password (short, mismatch), courses, classes, assignments, instalments, referral card | Pass |
| Access rules (database) | Read matrix: 27 tables × 6 roles (visitor, student, counsellor, trainer, manager, admin); drafts hidden from visitors/students | Pass |
| Privilege escalation | 21 write attacks: self-promote to admin, free enrolment, mark own payment paid, insert payments/coupons/testimonials/rewards, edit site content, delete dues, delete change history, counsellor/trainer/manager overreach | 20 blocked; 1 found (BUG-01), fixed |
| File storage | Uploads per role, file types, listing private course files | Pass (after BUG-02, BUG-03) |
| Server actions | All 71 checked for an auth guard (10 intentionally public, each protected by bot check or signed link) | Pass |
| API routes (10) | Exports admin-only; cron needs secret; Razorpay webhook/verify check signatures; brochure links signed | Pass |
| Secrets | Browser bundle (45 files) scanned for service key, cron secret, Turnstile/Resend/Razorpay secrets | Pass (0 found) |
| Security headers (live) | CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy | Pass |
| Leads (admin) | Board, list, bulk actions, WhatsApp queue, CSV import/export (earlier sprints + this pass) | Pass |
| Counsellor area | Own + unassigned leads only, no export/delete, can't reassign | Pass |
| Coupons | >100%, 0 value, bad characters, duplicate code, valid code | Pass |
| Courses | Publish gate, delete blocked with payments, delete unused course | Pass |
| Blog | Empty title, duplicate slug | Pass (after BUG-06) |
| Trainers | Create, `javascript:` link rejected, delete | Pass |
| Exports | Students, payments, leads CSV: 200, text/csv, admin only | Pass |
| Batches/teaching, reviews, referrals, placements, broadcasts, waitlist, calendar | Tested end to end in Sprints 6 and 7 the same day | Pass |
| Responsive UI | Phone (375 px) in each sprint; this pass: tablet (768 px) for 11 key public/admin pages | Pass: no horizontal scroll, no broken images |
| Performance (live) | 5 pages × 3 runs | 0.4 to 1.0 s to first byte warm; 3.1 s on the first (cold) request; pages 16 to 115 KB compressed |

## 4. Tests executed

| Check | Command / method | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | Pass |
| Lint | `npx eslint src` | Pass, 0 problems |
| Unit checks | `npm run check:templates` (templates, instalment split, CSV parser, progress maths), `check:attribution`, `check:markdown` | All pass |
| Production build | `next build` from a clean checkout | Pass, 75 pages |
| Access matrix + attack script | Python script against the local Supabase API with 6 role tokens | See section 3 |
| Browser tests | In-app browser driving real forms on the local server | See section 3 |
| Live checks | `curl` status codes, headers, timings on both live addresses | Pass |

## 5. Not tested (and why)

- **Online payments (Razorpay):** no keys configured; checkout correctly says payments are off. The code was tested with Razorpay test keys in an earlier session.
- **Email delivery:** Resend only delivers to the account owner until a domain is verified; sending code paths ran without errors.
- **Google sign-in to completion on the new address:** needs a real Google account and the Supabase sign-in address change (section 8).
- **Load testing** (hundreds of simultaneous users): not run.
- **Real devices:** layouts were checked with browser emulation (phone, tablet, desktop), not physical phones.

## 6. Security notes (no action required, or accepted)

- Staff-only SVG uploads are still allowed (needed for the "Recognised by" logos). An SVG can contain script that runs only if opened directly from the Supabase domain; site sessions aren't exposed. Accepted risk.
- Sign-out is a plain POST without a CSRF token: another site could sign a user out. Low impact.
- Login brute force relies on Supabase's built-in rate limits; public forms rely on Turnstile + a 2-minute duplicate guard.
- A Supabase secret key was pasted into chat earlier in the project: **create a new one** in Supabase (Project Settings → API) and send it to update Vercel.

## 7. Performance recommendations (not changed)

1. Public pages are rendered per request (~0.4 to 1 s). Caching the course catalogue/blog for a minute would cut this further.
2. Reports, brochure counts, scorecard and content health read whole tables. Fine at today's volume; revisit at ~10,000 leads.
3. The daily job sends emails one at a time; with hundreds of students per day it may need batching.

## 8. Production readiness

**The application code is ready.** These are outside the code and block a real launch:

1. **Supabase sign-in address:** set Site URL and Redirect URLs to `https://arka-infotech-cyan.vercel.app` (Authentication → URL Configuration). Until then Google sign-in on the new address returns to the old site.
2. **Razorpay live keys** (Key ID, Key Secret, webhook secret) for online payments.
3. **Own domain + Resend verification** so emails (receipts, reminders, reviews, broadcasts) reach students; also switch off "Confirm email" or connect Resend to Supabase so email/password sign-up works.
4. **Vercel plan:** if the client's Vercel account is on the free Hobby plan (not checked), upgrade it to Pro before launch; Hobby doesn't allow commercial sites. Retire the old project on the personal account when the move is confirmed.

Recommended before scaling: add Playwright end-to-end tests for the main flows (enquiry → lead → payment → enrolment → certificate). No test framework is installed today; I'd add it only with your OK.
