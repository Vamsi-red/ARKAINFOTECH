"use server";
import { z } from "zod";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { askGemini } from "@/lib/gemini";

const turns = z.array(z.object({ role: z.enum(["user", "model"]), text: z.string().trim().min(1).max(6000) })).min(1).max(40)
  .refine((t) => t[0].role === "user" && t.at(-1)!.role === "user" && t.every((x, i) => i === 0 || x.role !== t[i - 1].role), "Bad conversation");
const RULES = "Format with simple Markdown only: ## headings, - lists, 1. lists, **bold**, `code` and ``` code blocks; no tables. Never use emojis. Never ask for passwords, OTPs or payment details.";

// AI mentor and mock interview practice. The conversation lives in the browser; only the last 20 turns are sent.
export async function askAi(mode: "mentor" | "interview", history: unknown, topic = ""): Promise<{ text: string } | { error: string }> {
  const { profile } = await requireStudent(mode === "mentor" ? "/portal/ai-mentor" : "/portal/mock-interview");
  const t = turns.safeParse(Array.isArray(history) ? history.slice(-20) : history);
  if (!t.success || !["mentor", "interview"].includes(mode)) return { error: "Something went wrong. Start a new chat." };
  const name = profile.full_name?.split(" ")[0] || "the student";
  if (mode === "interview") {
    const role = String(topic).trim().slice(0, 200) || "a fresher IT role";
    return askGemini(profile.id, "interview", `You are a friendly but honest interviewer at an Indian IT company, running a mock interview with ${name} for: ${role}. Ask one question at a time and wait for the answer. After each answer give two or three lines of feedback (what was good, what was missing) and a score out of 10, then ask the next question. Mix technical questions with one or two HR questions, from easy to harder. After about 8 questions, or when ${name} says stop, end with a summary: strengths, topics to study, and an overall score out of 10. ${RULES}`, t.data);
  }
  const { data: mine } = await (await createClient()).from("enrolments").select("courses(title)").eq("student_id", profile.id).eq("status", "active");
  const courses = (mine ?? []).flatMap((e) => (e.courses ? [e.courses.title] : [])).join(", ") || "no course yet";
  return askGemini(profile.id, "mentor", `You are Arka Mentor, the study helper in the student portal of Arka Infotech, an IT training institute in India. You are talking to ${name}, whose courses are: ${courses}. Help with concepts, debugging code and errors, study plans, interview preparation and career questions in IT. Explain simply and step by step, with small examples, for someone learning. For assignment or project questions, guide them to the answer with hints and questions instead of writing the whole solution. Keep answers under 250 words unless asked for more. For fees, batches, class timings, certificates or placement rules, tell them to ask the Arka team through Report issue; don't guess. ${RULES}`, t.data);
}

// AI feedback on a resume against a job description (the ATS checker's free score is worked out in the browser).
export async function atsFeedback(resume: string, job: string): Promise<{ text: string } | { error: string }> {
  const { profile } = await requireStudent("/portal/ats-checker");
  const r = String(resume ?? "").trim().slice(0, 15000), j = String(job ?? "").trim().slice(0, 8000);
  if (r.length < 200) return { error: "Paste your whole resume first." };
  return askGemini(profile.id, "ats", `You review resumes the way applicant tracking systems and Indian IT recruiters do, for a student or fresher. Reply with these parts, each with a short heading line: 1. Match: a score out of 100${j ? " for this job" : ""} and one line why. 2. Missing keywords: skills and terms ${j ? "from the job description " : "recruiters expect "}that the resume lacks. 3. Rewrite these lines: three to five weak lines from the resume, each as "Before:" and "After:" with a stronger, measurable version. 4. Format fixes: anything that trips ATS parsers or recruiters. Never invent experience, employers or numbers the resume doesn't show; where a number would help, write [add number]. ${RULES}`,
    [{ role: "user", text: `RESUME:\n${r}${j ? `\n\nJOB DESCRIPTION:\n${j}` : "\n\nNo job description given: review it for fresher IT roles in general."}` }]);
}
