import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

// Service-role client: bypasses RLS. Server-only, used for verified payments and enquiry inserts.
export const createAdminClient = () =>
  createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
