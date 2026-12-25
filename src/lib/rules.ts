import "server-only";
import { createAdminClient } from "./supabase/admin";

import { readLimits, readRules } from "./rules-core";
export * from "./rules-core";

const setting = async (key: string) => ((await createAdminClient().from("admin_settings").select("value").eq("key", key).maybeSingle()).data?.value ?? {}) as Record<string, unknown>;

export const automation = async () => readRules(await setting("automation"));
export const approvalLimits = async () => readLimits(await setting("approvals"));
