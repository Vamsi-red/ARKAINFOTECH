// Coding practice, shared by the student pages and the server check: levels, points and how output is compared.
export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];
export const POINTS: Record<Level, number> = { easy: 10, medium: 20, hard: 30 }; // leaderboard points for solving one
export const LANGS = { python: "Python", javascript: "JavaScript" } as const;
export type Lang = keyof typeof LANGS;
export type Test = { in: string; out: string; sample: boolean };
export const SOLVES_FOR_JOB_READY = 3;

// A program's output matches the answer line by line, ignoring spaces at line ends and blank lines before or after.
export const tidy = (s: string) => s.replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).join("\n").replace(/^\n+|\n+$/g, "");
export const same = (got: string, want: string) => tidy(got) === tidy(want);
export const pointsFor = (level: string) => POINTS[level as Level] ?? 0;
