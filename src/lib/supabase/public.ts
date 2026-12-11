import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

// Anonymous, cookie-free client for public data (sitemap). RLS still applies.
export const createPublicClient = () =>
  createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
