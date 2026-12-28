// Branches (streams) that group tracks/domains: the website menu, home page, courses filter and registration form.
// ponytail: fixed list in code; a branches table if staff need to add new ones themselves.
export const BRANCHES = ["CSE / IT", "ECE", "EEE", "Mechanical", "Civil", "Medical", "BBA / MBA"] as const;
export const DEFAULT_BRANCH = BRANCHES[0];
export const branchOf = (b: string | null | undefined) => (BRANCHES as readonly string[]).includes(b ?? "") ? b! : DEFAULT_BRANCH;
// A course title without its "(Self-Paced)" / "(Mentor-Led)" part: the registration page shows one card per name.
export const plainTitle = (t: string) => t.replace(/\s*[-–—]?\s*\(\s*(self|mentor)[^)]*\)/gi, "").trim() || t;
export const branchSlug = (b: string) => b.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Full name and a line icon (24×24 stroke path) for each branch.
export const BRANCH_INFO: Record<string, { full: string; icon: string }> = {
  "CSE / IT": { full: "Computer Science & IT", icon: "M3 4h18v12H3zM8 20h8M12 16v4" },
  ECE: { full: "Electronics & Communication", icon: "M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4" },
  EEE: { full: "Electrical & Electronics", icon: "M13 2 4 14h7l-1 8 9-12h-7z" },
  Mechanical: { full: "Mechanical Engineering", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" },
  Civil: { full: "Civil Engineering", icon: "M4 21V5l8-3 8 3v16M2 21h20M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4" },
  Medical: { full: "Medical & Life Sciences", icon: "M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" },
  "BBA / MBA": { full: "Management Studies", icon: "M3 8h18v12H3zM8 8V5h8v3M3 13h18" },
};

// Every branch with its tracks (in track order) and how many courses each has. Tracks with no published course are left out.
export function byBranch<T extends { slug: string; branch?: string | null }>(tracks: T[], courses: { track: string | null }[]) {
  const count = (slug: string) => courses.filter((c) => c.track === slug).length;
  return BRANCHES.map((b) => {
    const list = tracks.filter((t) => branchOf(t.branch) === b && count(t.slug) > 0).map((t) => ({ ...t, courses: count(t.slug) }));
    return { name: b, slug: branchSlug(b), ...BRANCH_INFO[b], tracks: list, courses: list.reduce((a, t) => a + t.courses, 0) };
  });
}
