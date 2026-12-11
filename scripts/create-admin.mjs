// Create (or promote) an Arka admin account.
// Usage: node --env-file=.env.local scripts/create-admin.mjs admin@example.com 'StrongPassword' "Full Name"
import { createClient } from "@supabase/supabase-js";

const [email, password, name = "Arka Admin"] = process.argv.slice(2);
if (!email || !password || password.length < 10) {
  console.error("Usage: node --env-file=.env.local scripts/create-admin.mjs <email> <password (10+ chars)> [name]");
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
if (error && /already/i.test(error.message)) {
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  data = { user: list.users.find((u) => u.email === email) };
  error = null;
}
if (error || !data?.user) { console.error(error?.message ?? "user not found"); process.exit(1); }
const { error: e2 } = await db.from("profiles").update({ role: "admin", full_name: name }).eq("id", data.user.id);
if (e2) { console.error(e2.message); process.exit(1); }
console.log(`Admin ready: ${email}`);
