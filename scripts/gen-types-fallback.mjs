// Fallback type generator used while the local Supabase stack can't run.
// Prefer: npx supabase gen types typescript --local > src/lib/database.types.ts
import fs from "node:fs";
const T = {
  profiles: { id: "string", full_name: "string", email: "string | null", phone: "string | null", role: 'Database["public"]["Enums"]["app_role"]', created_at: "string", updated_at: "string" },
  tracks: { slug: "string", name: "string", lede: "string", image_url: "string | null", sort_order: "number" },
  courses: { id: "string", slug: "string", title: "string", track: "string", mode: "string", summary: "string", description: "string", fee: "number", original_fee: "number | null", duration: "string", skills: "string[]", included: "string[]", syllabus: "Json", syllabus_pdf_url: "string | null", image_url: "string | null", published: "boolean", sort_order: "number", created_at: "string", updated_at: "string" },
  trainers: { id: "string", name: "string", title: "string", bio: "string", photo_url: "string | null", linkedin_url: "string | null", published: "boolean", sort_order: "number", created_at: "string" },
  course_trainers: { course_id: "string", trainer_id: "string" },
  testimonials: { id: "string", name: "string", role: "string", quote: "string", course_id: "string | null", published: "boolean", sort_order: "number", created_at: "string" },
  site_content: { key: "string", value: "Json", updated_at: "string" },
  enquiries: { id: "string", name: "string", phone: "string", email: "string | null", course_id: "string | null", course_label: "string | null", message: "string | null", status: 'Database["public"]["Enums"]["enquiry_status"]', notes: "string | null", source: "string", created_at: "string", updated_at: "string" },
  payments: { id: "string", student_id: "string", course_id: "string", amount: "number", currency: "string", status: 'Database["public"]["Enums"]["payment_status"]', razorpay_order_id: "string | null", razorpay_payment_id: "string | null", method: "string | null", error_code: "string | null", error_description: "string | null", paid_at: "string | null", created_at: "string", updated_at: "string" },
  enrolments: { id: "string", student_id: "string", course_id: "string", payment_id: "string | null", source: "string", status: "string", created_at: "string" },
  course_resources: { id: "string", course_id: "string", title: "string", kind: "string", url: "string | null", file_path: "string | null", body: "string | null", sort_order: "number", created_at: "string" },
};
// required on insert (no default)
const REQ = { profiles: ["id"], tracks: ["slug", "name"], courses: ["slug", "title", "track", "fee"], trainers: ["name"], course_trainers: ["course_id", "trainer_id"], testimonials: ["name", "quote"], site_content: ["key", "value"], enquiries: ["name", "phone"], payments: ["student_id", "course_id", "amount"], enrolments: ["student_id", "course_id"], course_resources: ["course_id", "title"] };
// [table, column, referenced table, referenced column, oneToOne]
const FK = [["profiles", "id", null], ["courses", "track", "tracks", "slug"], ["course_trainers", "course_id", "courses", "id"], ["course_trainers", "trainer_id", "trainers", "id"],
  ["testimonials", "course_id", "courses", "id"], ["enquiries", "course_id", "courses", "id"], ["payments", "student_id", "profiles", "id"], ["payments", "course_id", "courses", "id"],
  ["enrolments", "student_id", "profiles", "id"], ["enrolments", "course_id", "courses", "id"], ["enrolments", "payment_id", "payments", "id"], ["course_resources", "course_id", "courses", "id"]].filter((f) => f[2]);
const tables = Object.entries(T).map(([name, cols]) => {
  const row = Object.entries(cols).map(([c, t]) => `          ${c}: ${t}`).join("\n");
  const ins = Object.entries(cols).map(([c, t]) => `          ${c}${REQ[name].includes(c) ? "" : "?"}: ${t}`).join("\n");
  const upd = Object.entries(cols).map(([c, t]) => `          ${c}?: ${t}`).join("\n");
  const rel = FK.filter((f) => f[0] === name).map(([t, c, rt, rc]) => `          { foreignKeyName: "${t}_${c}_fkey"; columns: ["${c}"]; isOneToOne: false; referencedRelation: "${rt}"; referencedColumns: ["${rc}"] }`).join(",\n");
  return `      ${name}: {\n        Row: {\n${row}\n        }\n        Insert: {\n${ins}\n        }\n        Update: {\n${upd}\n        }\n        Relationships: [\n${rel}\n        ]\n      }`;
}).join("\n");
const out = `export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
${tables}
    }
    Views: { [_ in never]: never }
    Functions: {
      is_admin: { Args: never; Returns: boolean }
      is_enrolled: { Args: { c: string }; Returns: boolean }
    }
    Enums: {
      app_role: "student" | "admin"
      enquiry_status: "new" | "contacted" | "interested" | "enrolled" | "closed"
      payment_status: "created" | "paid" | "failed" | "refunded"
    }
    CompositeTypes: { [_ in never]: never }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
`;
fs.writeFileSync(new URL("../src/lib/database.types.ts", import.meta.url), out);
console.log("wrote src/lib/database.types.ts");
