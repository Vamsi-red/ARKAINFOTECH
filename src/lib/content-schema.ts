// Field definitions for Admin → Website content. Each entry is one row in site_content.
export type Field = { name: string; label: string; type?: "text" | "textarea" | "url" | "image" };
export type Section = { key: string; label: string; help?: string; list?: boolean; fields: Field[] };

// Public pages whose Google title and description can be changed (Website content → Google titles). Courses and blog posts have their own.
// Sections HR may edit too (the job postings on the Careers page)
export const HR_CONTENT = ["jobs", "careers"];
export const SEO_PAGES = [["home", "Home"], ["courses", "Courses"], ["about", "About"], ["trainers", "Trainers"], ["placements", "Placements"], ["blog", "Blog"], ["careers", "Careers"], ["contact", "Contact"], ["faqs", "FAQs"]] as const;

export const CONTENT_SCHEMA: Section[] = [
  { key: "contact", label: "Contact details", help: "Used in the header, footer, contact page and every WhatsApp button.", fields: [
    { name: "phone", label: "Phone" }, { name: "whatsapp", label: "WhatsApp number with country code (e.g. 918688872742)" },
    { name: "email", label: "Email" }, { name: "location", label: "Location" },
    { name: "instagram", label: "Instagram URL", type: "url" }, { name: "instagram_handle", label: "Instagram handle" },
    { name: "linkedin", label: "LinkedIn URL", type: "url" }, { name: "linkedin_name", label: "LinkedIn name" },
    { name: "google_review_url", label: "Google review link (from your Google Business profile → “Ask for reviews”)", type: "url" }] },
  { key: "brand", label: "Brand", fields: [
    { name: "name", label: "Short name" }, { name: "legal_name", label: "Legal name" }, { name: "tagline", label: "Tagline" },
    { name: "footer_blurb", label: "Footer text", type: "textarea" }] },
  { key: "home", label: "Home page", fields: [
    { name: "hero_title", label: "Hero title" }, { name: "hero_text", label: "Hero text", type: "textarea" }, { name: "hero_image", label: "Hero image URL", type: "url" },
    { name: "mentor_title", label: "Mentor slide title" }, { name: "mentor_text", label: "Mentor slide text", type: "textarea" },
    { name: "recognition_title", label: "Recognised-by heading (e.g. Trusted. Recognised. Respected.)" },
    { name: "partners_title", label: "Partners heading (e.g. Our partners)" }, { name: "partners_text", label: "Partners line under the heading", type: "textarea" },
    { name: "offer_title", label: "Offer banner title" }, { name: "offer_text", label: "Offer banner text", type: "textarea" }] },
  { key: "recognitions", label: "Recognised by (logos below the hero)", list: true,
    help: "Logos shown in a strip just under the home page hero. Only add recognitions Arka actually holds (e.g. MSME/Udyam registration, Startup India, ISO certificate). Add a link to the certificate or registration page so visitors can verify it. The section stays hidden while this list is empty.",
    fields: [{ name: "name", label: "Name (e.g. MSME registered)" }, { name: "logo", label: "Logo", type: "image" }, { name: "link", label: "Verification link (optional)", type: "url" }] },
  { key: "partners", label: "Partners (logos near the bottom of the home page)", list: true,
    help: "Hiring partners, college partners and tech partners. Only add organisations that have agreed to be shown. Logos look best as PNG or SVG with a transparent background. The section stays hidden while this list is empty; the heading is under Home page.",
    fields: [{ name: "name", label: "Name (e.g. Infosys)" }, { name: "logo", label: "Logo", type: "image" }, { name: "kind", label: "Type (e.g. Hiring partner, College partner)" }, { name: "link", label: "Website (optional)", type: "url" }] },
  { key: "careers", label: "Careers page", help: "Text on the public Careers page (/careers). Applications go to the email below (or the contact email if empty) and WhatsApp.",
    fields: [{ name: "title", label: "Heading (e.g. Work with us)" }, { name: "intro", label: "Intro", type: "textarea" }, { name: "email", label: "Applications email (e.g. hr@arkainfotech.online)" }] },
  { key: "jobs", label: "Careers: open roles", list: true,
    help: "Each row is one opening on the Careers page. Remove a row when the role is filled. With no rows, the page invites people to send their CV anyway.",
    fields: [{ name: "title", label: "Role (e.g. DevOps Trainer)" }, { name: "type", label: "Type (Full-time, Part-time, Internship, Freelance)" }, { name: "location", label: "Location (e.g. Hyderabad / Remote)" },
      { name: "experience", label: "Experience (e.g. 2+ years)" }, { name: "summary", label: "One-line summary", type: "textarea" }, { name: "details", label: "Responsibilities and requirements (one per line)", type: "textarea" }] },
  { key: "offer_popup", label: "Offer popup", help: "Pops up on the public site when a visitor scrolls down, is about to leave, or after a delay, whichever comes first. Each visitor sees it once every few days. To give a discount, first create the code in Admin → Coupons, then type the same code here.", fields: [
    { name: "enabled", label: "Show popup? (yes / no)" }, { name: "eyebrow", label: "Small heading (e.g. Happy Diwali)" }, { name: "title", label: "Big headline (e.g. Flat 20% off)" },
    { name: "subtitle", label: "Line under the headline", type: "textarea" }, { name: "code", label: "Coupon code to reveal (optional, must exist in Coupons)" },
    { name: "ends_at", label: "Offer ends (YYYY-MM-DD, optional; shows a countdown and hides the popup after)" }, { name: "button", label: "Button text" },
    { name: "scroll_percent", label: "Show after scrolling this % of the page" }, { name: "delay_seconds", label: "…or after this many seconds" },
    { name: "show_again_days", label: "Show again to the same visitor after (days)" }] },
  { key: "announcement", label: "Website announcement", help: "One line in a strip across the top of every page of the website, e.g. a new batch or an offer. Empty the text to hide it; it also hides itself after the end date.", fields: [
    { name: "text", label: "Announcement (one short line)" }, { name: "link", label: "Link (optional: a page like /courses/devops, or a full https:// address)" },
    { name: "link_text", label: "Link text (e.g. See batches)" }, { name: "ends_at", label: "Show until (YYYY-MM-DD, optional)" }] },
  { key: "seo", label: "Google titles and descriptions", help: "What Google, WhatsApp and LinkedIn show for each page. Titles up to about 60 characters (shown as typed), descriptions up to about 160. Leave a box empty to keep the page's own. Courses and blog posts have theirs on their edit pages.",
    fields: SEO_PAGES.flatMap(([k, l]) => [{ name: `${k}_title`, label: `${l}: title` }, { name: `${k}_description`, label: `${l}: description` }]) },
  { key: "stats", label: "Stats (counters)", list: true, fields: [{ name: "value", label: "Value (e.g. 500+)" }, { name: "label", label: "Label" }] },
  { key: "why", label: "Why Arka points", list: true, fields: [{ name: "title", label: "Title" }, { name: "text", label: "Text", type: "textarea" }] },
  { key: "skills", label: "Skills tiles", list: true, fields: [{ name: "name", label: "Skill" }] },
  { key: "about", label: "About page", fields: [
    { name: "headline", label: "Headline" }, { name: "lede", label: "Intro", type: "textarea" }, { name: "quote", label: "Quote" },
    { name: "story_1", label: "Story paragraph 1", type: "textarea" }, { name: "story_2", label: "Story paragraph 2", type: "textarea" },
    { name: "mission", label: "Mission", type: "textarea" }, { name: "vision", label: "Vision", type: "textarea" }, { name: "image", label: "Image URL", type: "url" }] },
  { key: "pillars", label: "About: what we stand for", list: true, fields: [{ name: "name", label: "Item" }] },
  { key: "compare", label: "Self-Paced vs Mentor-Led table", list: true, fields: [{ name: "label", label: "Row" }, { name: "self", label: "Self-Paced" }, { name: "mentor", label: "Mentor-Led" }] },
  { key: "faqs", label: "FAQs", list: true, fields: [{ name: "q", label: "Question" }, { name: "a", label: "Answer", type: "textarea" }] },
  { key: "privacy", label: "Privacy policy", list: true, fields: [{ name: "title", label: "Heading" }, { name: "text", label: "Text", type: "textarea" }] },
  { key: "disclaimer", label: "Disclaimer", list: true, fields: [{ name: "title", label: "Heading" }, { name: "text", label: "Text", type: "textarea" }] },
];
