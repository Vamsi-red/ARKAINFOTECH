"use server";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { openProblem } from "@/lib/learning";
import { LANGS, same, type Test } from "@/lib/practice";

type Checked = { results: boolean[]; passed: number; total: number; solved: boolean; first: boolean } | { error: string };

// A coding practice submission: the browser ran the student's code on every test's input and sends what it printed; the
// answers are compared here, so hidden ones never leave the server. Keeps the latest code and when it first passed everything.
export async function submitPractice(problemId: unknown, language: unknown, code: unknown, outputs: unknown): Promise<Checked> {
  const { profile } = await requireStudent("/portal/practice");
  const id = String(problemId ?? ""), lang = String(language ?? ""), src = String(code ?? "");
  if (!(lang in LANGS) || !src.trim() || src.length > 20000 || !Array.isArray(outputs)) return { error: "Something went wrong. Reload the page and try again." };
  const p = await openProblem(profile.id, id);
  if (!p) return { error: "This problem isn't open to you." };
  const tests = p.tests as Test[];
  if (outputs.length !== tests.length) return { error: "The tests changed. Reload the page and submit again." };
  const results = tests.map((t, i) => same(String(outputs[i] ?? "").slice(0, 50000), t.out));
  const passed = results.filter(Boolean).length, solved = passed === tests.length, now = new Date().toISOString();
  const db = createAdminClient();
  const { data: before } = await db.from("practice_solves").select("solved_at").eq("problem_id", p.id).eq("student_id", profile.id).maybeSingle();
  const { error } = await db.from("practice_solves").upsert({ problem_id: p.id, student_id: profile.id, language: lang, code: src, passed, total: tests.length,
    solved_at: before?.solved_at ?? (solved ? now : null), updated_at: now });
  if (error) return { error: "Could not save your answer. Please try again." };
  return { results, passed, total: tests.length, solved, first: solved && !before?.solved_at };
}
