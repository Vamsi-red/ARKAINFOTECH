# Tracking plan: GA4 + Microsoft Clarity

- GA4 Measurement ID: `G-PQ3H9PQ0XD`
- Clarity project: `zrj05jl7yu`
- Every event goes through `trackEvent()` in `src/lib/analytics.ts`. It sends the event to GA4, adds the same event to the Clarity recording, and sets the params listed under "Clarity tags" so recordings can be filtered by them.
- Most clicks, forms, scrolling, copying and errors are caught by one set of document-wide listeners in `src/components/Analytics.tsx`. Elements with a `data-track="event_name"` attribute fire that event, with any `data-track-*` attributes as params and `data-track-item` as one GA4 ecommerce item (JSON).
- Nothing is tracked on admin, manager, counsellor or trainer screens. Names, emails, phone numbers and message text are never sent: `trackEvent` drops those params even if a caller passes them.

## Setup and page views

| What | Where |
|---|---|
| GA4 + Clarity load once per page, `afterInteractive`, from each root layout (`(site)` and `(app)` are separate roots) | `src/components/Analytics.tsx`, via `src/components/AnalyticsSlot.tsx` in both layouts |
| Script ids are `ga4-init` and `ms-clarity`. They must never be `gtag` or `clarity`: an element id becomes a `window` global and would hide the real function (this was why Clarity recorded nothing) | `src/components/Analytics.tsx` |
| Consent Mode v2 defaults: `analytics_storage` granted; `ad_storage`, `ad_user_data`, `ad_personalization` denied | `src/components/Analytics.tsx` |
| `page_view` on first load and on every client-side navigation (`page_path`, `page_location`, `page_title`). GA's automatic page view is off (`send_page_view: false`), so nothing is counted twice | `PageViews` in `src/components/Analytics.tsx` |
| `identifyUser`: Clarity `identify` with the internal user id (a random UUID, never email or phone) and GA user property `role` | `src/components/Analytics.tsx` |

## Events

| Event | Fires when | Params | File |
|---|---|---|---|
| `menu_open` / `menu_close` | Header Menu button | none | `Analytics.tsx` (click listener) |
| `nav_click` | Any link in the header, menu or footer | `link_text`, `link_url`, `location` (header, menu, footer) | `Analytics.tsx` |
| `logo_click` | Logo | `location` | `Analytics.tsx` |
| `search_open` | Header search button | none | `Analytics.tsx` |
| `search` | Search page: on arrival with `?s=`, then 1.2 s after typing stops | `search_term`, `results` | `src/components/site/SiteEffects.tsx` |
| `search_result_click` | A search result | `search_term`, `result_title` | `Analytics.tsx` |
| `whatsapp_click` | Any `wa.me` link, anywhere | `location` | `Analytics.tsx` |
| `phone_click` / `email_click` | `tel:` / `mailto:` links | `location` | `Analytics.tsx` |
| `social_click` | LinkedIn, Instagram, Facebook, YouTube, X links | `platform`, `location` | `Analytics.tsx` |
| `admin_click` | Links to admin/manager/counsellor/trainer areas or admin login | `location` | `Analytics.tsx` |
| `course_nav_click` | Bottom sticky bar (track links, Buy a course) | `course_category`, `link_url` | `Analytics.tsx` |
| `explore_course_click` | "Explore DevOps" style buttons (hero, menu) | `course_category`, `location` | `Analytics.tsx` |
| `view_item_list` | Courses page, each track page | `item_list_name`, `items[]` | `src/app/(site)/courses/page.tsx`, `src/app/(site)/[track]/page.tsx` |
| `select_item` | A course card (full item), or any other link to a course page | `item_list_name`, `items[]` | `courses/page.tsx` (data-track), `Analytics.tsx` |
| `view_item` | Course detail page | `currency`, `value`, `items[]` | `src/app/(site)/courses/[slug]/page.tsx` |
| `add_to_cart` | "Buy now" / "Book this batch", or any link to checkout | `items[]`, `value`, `currency`, `batch` | `courses/[slug]/page.tsx` (data-track), `Analytics.tsx` |
| `begin_checkout` | Pay button pressed | `currency`, `value`, `coupon`, `items[]` | `src/app/(app)/checkout/[slug]/CheckoutButton.tsx` |
| `add_payment_info` | Razorpay window opens (order created) | `currency`, `value`, `payment_type`, `items[]` | `CheckoutButton.tsx` |
| `purchase` | Payment page, only after the server has confirmed the payment as paid; once per payment | `transaction_id`, `value`, `currency`, `items[]` | `src/components/app/PurchaseEvent.tsx` on `src/app/(app)/portal/payments/[id]/page.tsx` |
| `payment_failed` | Razorpay reports a failed payment | `course`, `reason`, `value`, `currency` | `CheckoutButton.tsx` |
| `checkout_cancelled` | Razorpay window closed without paying | `course` | `CheckoutButton.tsx` |
| `form_start` | First focus in a form (once per form per page) | `form_name` | `Analytics.tsx` |
| `form_submit` | Form submitted | `form_name` | `Analytics.tsx` |
| `form_error` | Browser validation fails (`field` = field name), or the server returns an error (`field: server`) | `form_name`, `field` | `Analytics.tsx`, `EnquiryForm.tsx`, `LeadForm.tsx`, `AuthForm.tsx` |
| `generate_lead` | Enquiry, brochure or offer pop-up form succeeds | `form_name`, `course_interest` | `src/components/site/EnquiryForm.tsx`, `LeadForm.tsx`, `OfferPopup.tsx` |
| `sign_up` | Email sign-up succeeds | `method: email` | `src/components/app/AuthForm.tsx` |
| `login` | After a successful sign-in (email or Google), on the first page that shows the user signed in | `method` | `AuthForm.tsx`, `GoogleButton.tsx`, `Analytics.tsx` |
| `logout` | Sign out button | none | `src/components/app/Shell.tsx` (data-track) |
| `view_promotion` | Offer pop-up shown | `promotion_name` | `src/components/site/OfferPopup.tsx` |
| `chat_open` / `chat_close` | Ask Arka opened / closed | `message_count` | `src/components/site/AskArka.tsx` |
| `chat_message_sent` | A question asked (text is never sent) | `message_count`, `via` (button/typed), `answered`, `topic` (button label only) | `AskArka.tsx` |
| `chat_cta_click` | A link inside an answer | `cta` | `AskArka.tsx` |
| `file_download` | Brochure / syllabus links | `file_name`, `course_interest` | `LeadForm.tsx` (data-track), `Analytics.tsx` (any `.pdf` or `download` link) |
| `sample_lesson_click` | Free sample lesson link | `course_interest` | `LeadForm.tsx` |
| `cta_click` | Any other `.btn` / "more" / text link button | `cta_text`, `location`, `link_url` | `Analytics.tsx` |
| `outbound_click` | Links to other websites | `url` | `Analytics.tsx` |
| `scroll_depth` | 25, 50, 75, 90 % of a page, once each per page | `percent`, `page` | `Analytics.tsx` |
| `copy_text` | Visitor copies text (content is not sent) | `location` | `Analytics.tsx` |
| `error_404` | Not-found page | `path` | `src/app/(site)/not-found.tsx` |
| `js_error` | Uncaught error / promise rejection, or an error page shown | `message` (first 100 characters), `page`, `boundary` | `Analytics.tsx`, `src/app/(site)/error.tsx`, `src/app/(app)/error.tsx` |

Not tracked, on purpose: video events. The public site has no embedded videos (the sample lesson opens on another site), so `video_start` / `video_progress` / `video_complete` have nothing to attach to. Add them with the player when a video is embedded.

Clarity tags (filters in Clarity): `location`, `course_category`, `item_variant`, `form_name`, `cta_text`, `method`, `search_term`, `reason`, `platform`, plus `role` for signed-in users.

## Privacy

- `data-clarity-mask="true"` on every name, phone, email, college, message and password field (enquiry, brochure, offer pop-up, waitlist, sign-in, sign-up, profile, checkout phone) and on the Ask Arka input.
- The whole student portal content area and the signed-in name are masked in Clarity recordings (`Shell.tsx`).
- Staff screens load neither tool.

## GA4 setup (GA Admin)

Custom definitions to register (Admin, then Custom definitions, then Create custom dimension):

| Dimension | Scope | Parameter |
|---|---|---|
| Location | Event | `location` |
| Course category | Event | `course_category` |
| CTA text | Event | `cta_text` |
| Form name | Event | `form_name` |
| Form field | Event | `field` |
| Course interest | Event | `course_interest` |
| Link text | Event | `link_text` |
| Link URL | Event | `link_url` |
| Platform | Event | `platform` |
| Method | Event | `method` |
| Payment failure reason | Event | `reason` |
| File name | Event | `file_name` |
| Chat via | Event | `via` |
| Chat answered | Event | `answered` |
| Result title | Event | `result_title` |
| Error message | Event | `message` |
| Page path (custom events) | Event | `page` |
| Role | User | `role` |

`item_variant`, `item_category` and `search_term` are built into GA4 ecommerce and site search reports, so they need no custom dimension. Custom metrics (Event scope): `percent` (scroll depth), `message_count`.

Key events (Admin, then Events, then mark as key event): `generate_lead`, `sign_up`, `begin_checkout`, `purchase`, `whatsapp_click`. Worth adding: `phone_click`, `add_to_cart`.

Also in GA Admin, Data streams, your web stream, Enhanced measurement: switch off "Page changes based on browser history events", because the site now sends its own page views on navigation. Keep the others on. "File downloads" will also count brochure PDFs, so expect it next to our `file_download`.

## Testing

1. On the live site, add `?debug_mode=1` to any URL (e.g. `https://www.arkainfotech.online/?debug_mode=1`). Open GA Admin, then DebugView: events appear within a few seconds. In local development, debug mode is always on and each event is also printed in the browser console as `[analytics] event_name {params}`.
2. In the browser console:
   - `typeof clarity` returns `"function"` (it was `"object"` before the fix).
   - `typeof gtag` returns `"function"`.
3. In the Network tab, filter by `collect`: you should see requests to `*.clarity.ms/collect` and `google-analytics.com/g/collect` (the GA ones carry `en=` with the event name).
4. Click through: Menu, a track in the bottom bar, a course card, Buy now, a WhatsApp button, submit an enquiry. Each shows up in DebugView with the params above.
5. Clarity: recordings appear in the dashboard after about 30 minutes; filter by the custom tags or Smart events.
