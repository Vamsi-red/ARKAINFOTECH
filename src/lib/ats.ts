// ATS checker: a free, instant resume score worked out in the browser (no AI, nothing sent anywhere).
// ponytail: word lists and simple rules, the way basic applicant tracking systems scan. The AI feedback button covers the rest.

const TECH = "aws azure gcp cloud linux unix bash shell git github gitlab docker kubernetes k8s helm terraform ansible jenkins ci/cd devops sre prometheus grafana nginx apache python java javascript typescript c++ c# golang rust php ruby kotlin swift sql mysql postgresql postgres mongodb redis oracle nosql html css sass tailwind bootstrap react angular vue next.js node.js express django flask spring fastapi rest api graphql microservices agile scrum jira selenium testing junit pytest cypress pandas numpy excel tableau powerbi power-bi spark hadoop kafka airflow etl machine-learning ml ai deep-learning tensorflow pytorch nlp llm data-analysis statistics networking tcp/ip dns security cybersecurity firewall siem android ios flutter figma photoshop seo sap salesforce servicenow".split(" ");
const STOP = new Set("a an and or the of to in on for with at by from as is are be been was were will would can could should must may this that these those it its we you your our they their he she i me my us not no but if then than so such very more most other any all each every also into over under about across per via etc using use used who what which when where why how able ability strong good excellent great knowledge understanding experience experienced years year work working worked team teams role roles job candidate candidates company client clients business skills skill required requirements preferred plus including include includes like new well related relevant least minimum degree bachelor bachelors master masters equivalent field responsibilities responsible duties ensure develop developing support provide join looking opportunity environment based within day days time full part help make need needs must-have nice-to-have".split(" "));
const VERBS = new Set("built created designed developed implemented automated deployed configured managed led launched improved reduced increased optimized migrated integrated wrote tested debugged fixed analyzed analysed delivered maintained monitored set organized organised trained mentored presented collaborated achieved resolved streamlined secured scaled containerized containerised documented researched coordinated planned established handled completed won".split(" "));

const norm = (w: string) => w.replace(/[.\-\s]/g, "");
const words = (text: string) => text.toLowerCase().match(/[a-z][a-z0-9+#./-]*[a-z0-9+#]|[a-z]/g) ?? [];

// The terms a job description asks for: known tech words, plus any other word it repeats.
export function jobKeywords(job: string) {
  const w = words(job), count = new Map<string, number>();
  for (const x of w) if (!STOP.has(x) && x.length > 1) count.set(x, (count.get(x) ?? 0) + 1);
  const tech = new Set(TECH.map(norm));
  return [...count].filter(([k, n]) => tech.has(norm(k)) || n >= 2).sort((a, b) => Number(tech.has(norm(b[0]))) - Number(tech.has(norm(a[0]))) || b[1] - a[1]).slice(0, 30).map(([k]) => k);
}

export type Check = { label: string; got: number; max: number; tip: string };
export function scoreResume(resume: string, job = "") {
  const text = resume.toLowerCase(), w = words(resume), have = new Set(w.map(norm));
  const wanted = job.trim() ? jobKeywords(job) : TECH;
  const found = wanted.filter((k) => have.has(norm(k))), missing = job.trim() ? wanted.filter((k) => !have.has(norm(k))) : [];
  const lines = resume.split(/\n+/).map((l) => l.replace(/^[\s\-*•●▪◦·>]+/, "").trim()).filter(Boolean);
  const verbs = lines.filter((l) => VERBS.has(l.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, ""))).length;
  const numbers = lines.filter((l) => /\d+\s*(%|\+|x\b|k\b|lakh|crore|users|ms|hours|days|servers|projects)/i.test(l) || /(\d[\d,.]*\s*(to|->|→)\s*\d)/.test(l)).length;
  const firstPerson = (resume.match(/\b(I|[Mm]e|[Mm]y)\b/g) ?? []).length;
  const has = (re: RegExp) => re.test(text);
  const sections = [has(/[\w.+-]+@[\w-]+\.[\w.]+/) && has(/(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/), has(/\beducation\b|\bqualification/), has(/\bskills?\b/), has(/\bprojects?\b|\bexperience\b|\binternship/)];
  const n = w.length;
  const checks: Check[] = [
    { label: job.trim() ? "Keywords from the job" : "Technical keywords", max: 40, got: Math.round(40 * Math.min(1, found.length / (job.trim() ? Math.max(1, wanted.length) : 10))),
      tip: job.trim() ? (missing.length ? "Add the missing words below where they're true for you, in Skills and in your project lines." : "Your resume covers the job's keywords.") : "Paste a job description to check against a real opening. Name the tools you used." },
    { label: "Sections", max: 20, got: sections.filter(Boolean).length * 5, tip: sections.every(Boolean) ? "Contact, education, skills and projects are all there." : `Add: ${["email and phone", "Education", "Skills", "Projects or Experience"].filter((_, i) => !sections[i]).join(", ")}.` },
    { label: "Length", max: 10, got: n >= 250 && n <= 800 ? 10 : n >= 150 && n <= 1100 ? 5 : 0, tip: `${n} words. ${n < 250 ? "Too short: describe your projects and what you did." : n > 800 ? "Too long for a fresher: keep it to one page, about 400 to 700 words." : "A good length."}` },
    { label: "Action words", max: 10, got: Math.min(10, verbs * 2), tip: verbs >= 5 ? "Lines start with strong action words." : "Start bullet points with words like Built, Deployed, Automated, Reduced." },
    { label: "Numbers and results", max: 10, got: Math.min(10, Math.round(numbers * 3.4)), tip: numbers >= 3 ? "You show results with numbers." : "Add numbers: 'cut deploy time from 20 to 5 minutes', '3 microservices', '500+ users'." },
    { label: "Clean writing", max: 10, got: Math.max(0, 10 - Math.min(6, firstPerson * 2) - (has(/github\.com|linkedin\.com/) ? 0 : 4)), tip: [firstPerson ? `Drop "I", "me" and "my" (${firstPerson} found).` : "", has(/github\.com|linkedin\.com/) ? "" : "Add your GitHub and LinkedIn links."].filter(Boolean).join(" ") || "No first-person words, and your links are there." },
  ];
  return { score: checks.reduce((a, c) => a + c.got, 0), checks, found, missing };
}
