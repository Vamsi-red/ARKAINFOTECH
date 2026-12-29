// The AI mock interview: shared by the interview room (browser) and the server actions that call Gemini.
export const QUESTIONS = 8; // ponytail: one length for everyone (about 15 minutes); a length picker when students ask for one
export const INTERVIEWER = { name: "Kiran", title: "Senior Engineer, interview panel" };
export type Setup = { role: string; job: string; resume: string };
export type Report = {
  rating: number; // overall, 1 to 5 (like the team's mock interview rating)
  verdict: string;
  summary: string;
  areas: [string, number][];
  strengths: string[];
  improve: string[];
  answers: { question: string; rating: number; note: string }[];
};

const AREAS = [["technical", "Technical knowledge"], ["communication", "Communication"], ["problemSolving", "Problem solving"], ["confidence", "Confidence"]] as const;
const rate = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));
const str = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const list = (a: unknown, n: number, max: number) => (Array.isArray(a) ? a : []).map((x) => str(x, max)).filter(Boolean).slice(0, n);
export const verdict = (rating: number) => (rating >= 4 ? "Ready for interviews" : rating === 3 ? "Almost ready" : "Needs more practice");

// The report Gemini writes as JSON, checked and trimmed; null when it isn't usable.
export function readReport(raw: string): Report | null {
  let j: Record<string, unknown>;
  try { j = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { return null; }
  const summary = str(j?.summary, 1500);
  if (!summary) return null;
  const areas = (j.areas ?? {}) as Record<string, unknown>, rating = rate(j.rating);
  return {
    rating, verdict: verdict(rating), summary,
    areas: AREAS.map(([k, label]) => [label, rate(areas[k])]),
    strengths: list(j.strengths, 4, 300),
    improve: list(j.improve, 5, 300),
    answers: (Array.isArray(j.answers) ? j.answers : []).slice(0, QUESTIONS + 4)
      .map((a: Record<string, unknown>) => ({ question: str(a?.question, 200), rating: rate(a?.rating), note: str(a?.note, 300) })).filter((a) => a.question),
  };
}
