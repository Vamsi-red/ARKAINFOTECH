import { peekSession } from "@/lib/auth";
import Analytics from "./Analytics";

// Server side: hands the signed-in user's internal id + role (never email/phone) to the trackers.
export default async function AnalyticsSlot() {
  const { user, profile } = await peekSession();
  return <Analytics user={user ? { id: user.id, role: profile?.role ?? "student" } : null} />;
}
