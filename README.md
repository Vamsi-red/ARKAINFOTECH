# Arka Infotech platform

Public website, student portal, admin dashboard and Razorpay payments for **Arka Infotech Pvt. Ltd**.

Stack: Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Supabase (Postgres, Auth, Storage), Razorpay, GA4, Microsoft Clarity.

## What is where

| Area | URL | Notes |
|---|---|---|
| Public website | `/`, `/courses`, `/courses/[slug]`, `/data-science`, `/devops`, `/about`, `/contact`, `/faqs`, `/privacy`, `/disclaimer`, `/search` | Design and animations ported from the original static Arka site (`src/app/(site)/site.css` + `SiteEffects`). All text, fees, courses, trainers and testimonials come from the database. |
| Enquiry form | on home, courses, course and contact pages | Saved to `enquiries`; student can continue on WhatsApp. |
| Student portal | `/register`, `/login`, `/portal/*` | Dashboard, my courses + learning resources, browse, payments & enrolment history, profile. |
| Checkout | `/checkout/[slug]` | Razorpay Checkout. Price always read from the database. |
| Admin | `/admin/*` | Dashboard stats, enquiries (status, notes, search, filter, CSV), courses (fees, duration, syllabus + PDF, image, resources, trainers, publish), students (manual enrol / remove access, CSV), payments (filter, CSV), trainers, testimonials, website content. |

Code map: `src/app/(site)` public pages · `src/app/(app)` portal, admin, auth, checkout (Tailwind) · `src/app/actions` server actions · `src/app/api` payment routes + webhook · `src/lib` data access, auth, Razorpay · `supabase/migrations` schema + RLS · `supabase/seed.sql` Arka's real content.

## Local development

Needs Node 20+, Docker Desktop (for local Supabase) and about 10 GB free disk.

```bash
npm install
npx supabase start          # first run downloads the Supabase images
npx supabase db reset       # applies migrations + seed.sql
npx supabase status         # copy API URL, anon key, service_role key into .env.local
cp .env.example .env.local  # then fill it in
npm run db:types            # regenerate src/lib/database.types.ts from the live schema
npm run create-admin -- admin@example.com 'a-strong-password' "Admin Name"
npm run dev                 # http://localhost:3243
```

Local auth emails (confirmations, password resets) appear in Mailpit: http://127.0.0.1:55424.

Local quirks on this Mac (Docker Desktop 4.74, Apple M2): Supabase's `storage-api:v1.84.19` and `realtime` images crash (Node/Erlang segfault). `supabase/config.toml` turns realtime off (the app doesn't use it) and `supabase/.temp/storage-version` pins storage to `v1.70.0`. Neither affects the hosted Supabase project.

## How payments work

1. Student clicks **Buy now** → `/checkout/[slug]` (must be signed in).
2. Server action `startCheckout` reads the fee from the DB, inserts a `payments` row (`created`) and creates a Razorpay order for that amount.
3. Razorpay Checkout opens in the browser. On success the browser posts to `/api/payments/verify`, which checks the HMAC signature (`order_id|payment_id` with the key secret).
4. `markOrderPaid` sets the payment to `paid` and upserts the `enrolments` row → the course appears in the portal immediately.
5. `/api/razorpay/webhook` receives `payment.captured` / `order.paid` / `payment.failed`, verifies `X-Razorpay-Signature` with the webhook secret and runs the same idempotent logic, so enrolment still happens if the student closes the tab mid-payment. Amount mismatches are refused.
6. Failures are stored with Razorpay's error code/description and shown on `/portal/payments/[id]` with a **Try again** button.

Payments and enrolments are only ever written by the server (service-role key). Students can read only their own rows (Postgres RLS).

## Going live checklist

1. **Supabase cloud project** (ideally in Arka's account): create it, then
   `npx supabase link --project-ref <ref>` and `npx supabase db push`; run `supabase/seed.sql` once in the SQL editor.
   - Auth → URL configuration: Site URL `https://<domain>`, redirect URL `https://<domain>/auth/confirm`.
   - Auth → Email: turn on **Confirm email**; set a custom SMTP sender (e.g. Resend / Zoho) so emails don't hit the free rate limit.
   - Create the first admin with `npm run create-admin` using the production env vars.
2. **Razorpay** (account in Arka's name, KYC approved):
   - API keys → `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (start with `rzp_test_`, switch to `rzp_live_` after KYC).
   - Webhooks → URL `https://<domain>/api/razorpay/webhook`, events `payment.captured`, `payment.failed`, `order.paid`, secret → `RAZORPAY_WEBHOOK_SECRET`.
   - Settings → Payment capture: automatic.
3. **Vercel**: import the repo, set every variable from `.env.example` (Production), deploy, add the domain and point DNS (A `76.76.21.21` / CNAME `cname.vercel-dns.com`).
4. **Analytics**: GA4 property → Measurement ID → `NEXT_PUBLIC_GA_ID`; mark `purchase` and `generate_lead` as key events. Clarity project ID → `NEXT_PUBLIC_CLARITY_ID`.
5. Test on the live domain with Razorpay test keys: register → buy → success → course in portal; a failed card (`4000 0000 0000 0002`-style test failure) → failed status; enquiry → appears in admin; CSV export opens in Excel.
6. Switch Razorpay to live keys and do one real ₹1-style purchase (or full fee + refund from the Razorpay dashboard).

## Security notes

- Row Level Security on every table; admin rights come from `profiles.role = 'admin'` (only changeable by an admin or the service role; a trigger blocks self-promotion).
- `/portal`, `/admin`, `/checkout` are guarded in `src/proxy.ts` (session) and again in each layout/action (role). Every admin server action re-checks the role.
- Service-role key is server-only (`server-only` import guard). Never prefix it with `NEXT_PUBLIC_`.
- Security headers + Content-Security-Policy in `next.config.ts` (allows Supabase, Razorpay, GA4, Clarity, Unsplash, Google Fonts only).
- Enquiry form: server-side validation, honeypot, 2-minute duplicate guard per phone. Put Vercel Firewall / a rate limiter in front if spam appears.
- CSV exports neutralise spreadsheet formulas. Course learning files live in a private bucket and are served with 1-hour signed links to enrolled students only.

## Content still needed from Arka

- Course durations, real syllabus/module list (current module text is derived from the skills on the old site), syllabus PDFs.
- Trainer profiles (the section stays hidden until at least one trainer is added in Admin → Trainers).
- Confirm the stats (500+ students, 20+ projects, 4.9 rating) and review the updated Privacy Policy (now mentions accounts, Razorpay and analytics).
