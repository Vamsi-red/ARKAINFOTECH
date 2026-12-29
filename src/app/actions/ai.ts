"use server";
import { z } from "zod";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { askGemini } from "@/lib/gemini";
import { INTERVIEWER, QUESTIONS, readReport, type Report } from "@/lib/interview";

const turns = z.array(z.object({ role: z.enum(["user", "model"]), text: z.string().trim().min(1).max(6000) })).min(1).max(40)
  .refine((t) => t[0].role === "user" && t.at(-1)!.role === "user" && t.every((x, i) => i === 0 || x.role !== t[i - 1].role), "Bad conversation");
const RULES = "Format with simple Markdown only: ## headings, - lists, 1. lists, **bold**, `code` and ``` code blocks; no tables. Never use emojis. Never ask for passwords, OTPs or payment details.";

// The AI mentor. The conversation lives in the browser; only the last 20 turns are sent.
export async function askAi(history: unknown): Promise<{ text: string } | { error: string }> {
  const { profile } = await requireStudent("/portal/ai-mentor");
  const t = turns.safeParse(Array.isArray(history) ? history.slice(-20) : history);
  if (!t.success) return { error: "Something went wrong. Start a new chat." };
  const name = profile.full_name?.split(" ")[0] || "the student";
  const { data: mine } = await (await createClient()).from("enrolments").select("courses(title)").eq("student_id", profile.id).eq("status", "active");
  const courses = (mine ?? []).flatMap((e) => (e.courses ? [e.courses.title] : [])).join(", ") || "no course yet";
  return askGemini(profile.id, "mentor", `You are Arka Mentor, the study helper in the student portal of Arka Infotech, an IT training institute in India. You are talking to ${name}, whose courses are: ${courses}. Help with concepts, debugging code and errors, study plans, interview preparation and career questions in IT. Explain simply and step by step, with small examples, for someone learning. For assignment or project questions, guide them to the answer with hints and questions instead of writing the whole solution. Keep answers under 250 words unless asked for more. For fees, batches, class timings, certificates or placement rules, tell them to ask the Arka team through Report issue; don't guess. ${RULES}`, t.data);
}

// The AI mock interview: the student's role, job post and resume, then the conversation so far (kept in their browser).
const setup = z.object({ role: z.string().trim().min(3).max(200), job: z.string().trim().min(30).max(8000), resume: z.string().trim().min(100).max(15000) });
async function interview(s: unknown, history: unknown) {
  const { profile } = await requireStudent("/portal/mock-interview");
  const p = setup.safeParse(s), t = turns.safeParse(history);
  return p.success && t.success ? { profile, name: profile.full_name?.split(" ")[0] || "the candidate", s: p.data, t: t.data } : null;
}

// Kiran's next line: a short reaction to the last answer and one question, spoken aloud in the browser.
export async function interviewTurn(s: unknown, history: unknown): Promise<{ text: string } | { error: string }> {
  const x = await interview(s, history);
  if (!x) return { error: "Something went wrong. Start a new interview." };
  const k = x.t.filter((m) => m.role === "model").length + 1;
  if (k > QUESTIONS) return { error: "This interview is over." };
  const r = await askGemini(x.profile.id, "interview", `You are ${INTERVIEWER.name}, a senior engineer at an Indian IT company, taking a live job interview with ${x.name} for the role: ${x.s.role}. This is a real interview, not a chat: everything you write is spoken aloud to the candidate.

JOB DESCRIPTION:
${x.s.job}

CANDIDATE'S RESUME:
${x.s.resume}

How you run it:
- Ask exactly one question per turn, then stop and wait. Never answer your own question, and never give scores, tips or the right answer during the interview.
- Talk like a real person on a call: plain spoken English, short sentences, under 60 words. No Markdown, lists, headings, emojis or stage directions.
- Begin each turn with a short, natural reaction to their last answer (a few words, such as "Okay, makes sense." or "Hmm, let me push on that a little."). Don't praise every answer.
- If an answer is vague, wrong or very short, ask one short follow-up on it instead of changing topic.
- Order: greet ${x.name} by name, introduce yourself in one line and ask them to introduce themselves; then questions on the projects and skills in their resume; then technical questions for this role and job description, easier to harder; one practical scenario or problem-solving question; one behavioural or HR question near the end.
- Pitch everything at a fresher or junior candidate for this role. If they go off topic, steer back politely. Never ask for passwords, OTPs or payment details.

This is question ${k} of ${QUESTIONS}.${k === QUESTIONS ? ' It is the last one: say so naturally, for example "One last question."' : ""}`, x.t);
  return "text" in r ? { text: r.text.replace(/[*#`]/g, "").trim() } : r;
}

// The report at the end (or when the student ends early, after two answers or more).
export async function interviewReport(s: unknown, history: unknown): Promise<{ report: Report } | { error: string }> {
  const x = await interview(s, history);
  if (!x) return { error: "Something went wrong. Start a new interview." };
  const answered = x.t.filter((m) => m.role === "user").length - 1; // the first turn only joins the call
  if (answered < 2) return { error: "Answer at least two questions to get a report." };
  const transcript = x.t.slice(1).map((m) => `${m.role === "model" ? "Interviewer" : "Candidate"}: ${m.text}`).join("\n\n");
  const r = await askGemini(x.profile.id, "interview", `You were the interviewer in this mock interview with ${x.name}, a fresher or junior candidate, for the role: ${x.s.role}. It has ended${answered < QUESTIONS ? `, early, after ${answered} answers` : ""}. Judge it honestly and fairly, as a real interviewer would: short, vague or wrong answers score low. Reply with JSON only, in exactly this shape:
{"rating": 1-5, "areas": {"technical": 1-5, "communication": 1-5, "problemSolving": 1-5, "confidence": 1-5}, "summary": "...", "strengths": ["..."], "improve": ["..."], "answers": [{"question": "...", "rating": 1-5, "note": "..."}]}
Ratings are whole numbers. summary: 5 or 6 sentences to ${x.name} ("You ...") on how the interview went overall. strengths: 2 to 4 specific things they did well, from their answers. improve: 3 to 5 specific, practical things to work on next (topics to study, how to structure answers, for example the STAR method for behavioural questions). answers: one item per question asked, the question shortened to under 15 words and a one-sentence note on the answer. No Markdown and no emojis.`,
    [{ role: "user", text: `ROLE: ${x.s.role}\n\nJOB DESCRIPTION:\n${x.s.job}\n\nTRANSCRIPT:\n${transcript}` }], { json: true });
  if (!("text" in r)) return r;
  const report = readReport(r.text);
  return report ? { report } : { error: "The report didn't come through. Please try again." };
}

// AI feedback on a resume against a job description (the ATS checker's free score is worked out in the browser).
export async function atsFeedback(resume: string, job: string): Promise<{ text: string } | { error: string }> {
  const { profile } = await requireStudent("/portal/ats-checker");
  const r = String(resume ?? "").trim().slice(0, 15000), j = String(job ?? "").trim().slice(0, 8000);
  if (r.length < 200) return { error: "Paste your whole resume first." };
  return askGemini(profile.id, "ats", `You review resumes the way applicant tracking systems and Indian IT recruiters do, for a student or fresher. Reply with these parts, each with a short heading line: 1. Match: a score out of 100${j ? " for this job" : ""} and one line why. 2. Missing keywords: skills and terms ${j ? "from the job description " : "recruiters expect "}that the resume lacks. 3. Rewrite these lines: three to five weak lines from the resume, each as "Before:" and "After:" with a stronger, measurable version. 4. Format fixes: anything that trips ATS parsers or recruiters. Never invent experience, employers or numbers the resume doesn't show; where a number would help, write [add number]. ${RULES}`,
    [{ role: "user", text: `RESUME:\n${r}${j ? `\n\nJOB DESCRIPTION:\n${j}` : "\n\nNo job description given: review it for fresher IT roles in general."}` }]);
}

// A resume uploaded from the computer (a PDF or a photo, in the student's own folder), read into plain text for the
// mock interview and the ATS checker. The file is deleted straight after: only the text is kept, in the browser.
const READ = /^application\/pdf$|^image\/(png|jpeg|webp)$/;
export async function readResumeFile(path: unknown): Promise<{ text: string } | { error: string }> {
  const { profile } = await requireStudent("/portal");
  const p = String(path ?? "");
  if (!p.startsWith(`students/${profile.id}/resume-read/`) || p.includes("..")) return { error: "Upload your resume again." };
  const store = createAdminClient().storage.from("student-files");
  const { data: file } = await store.download(p);
  await store.remove([p]);
  if (!file || file.size > 5_000_000 || !READ.test(file.type)) return { error: "Upload a PDF or a photo of your resume, up to 5 MB." };
  const r = await askGemini(profile.id, "ats", "You copy resumes into plain text. Reply with the resume's full text exactly as written, keeping its sections, line order, dates, links and contact details, with a blank line between sections and \"- \" for bullet points. Fix nothing, add nothing, no comments and no Markdown. If the file is not a resume or CV, reply with exactly: NOT_A_RESUME",
    [{ role: "user", text: "Copy this resume as plain text." }], { file: { mimeType: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") } });
  if (!("text" in r)) return r;
  if (r.text.startsWith("NOT_A_RESUME")) return { error: "That file doesn't look like a resume. Try another file." };
  return { text: r.text.replace(/[*#`]/g, "").trim().slice(0, 15000) };
}
