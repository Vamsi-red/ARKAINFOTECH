import { jobKeywords, scoreResume } from "../src/lib/ats.ts";
const job = "We need a DevOps engineer with Docker, Kubernetes and Jenkins. Docker experience required. AWS is a plus. Strong team skills.";
const k = jobKeywords(job);
for (const w of ["docker", "kubernetes", "jenkins", "aws"]) if (!k.includes(w)) { console.error("MISSING KEYWORD", w, k); process.exit(1); }
for (const w of ["strong", "team", "experience", "required"]) if (k.includes(w)) { console.error("STOPWORD KEPT", w, k); process.exit(1); }
const good = `Priya Sharma\npriya@gmail.com +91 98765 43210 github.com/priya linkedin.com/in/priya\nEducation\nB.Tech CSE, 2026\nSkills\nDevOps, Docker, Kubernetes, Jenkins, AWS, Linux, Git\nProjects\n${"- Built a CI/CD pipeline with Jenkins and Docker that cut deploy time from 20 to 5 minutes for 3 microservices\n- Deployed a Kubernetes cluster on AWS serving 500+ users with 99% uptime\n".repeat(6)}`;
const bad = "I am a hard working person. I want a job in my field. I like computers and I am a quick learner and my goal is to grow.";
const g = scoreResume(good, job), b = scoreResume(bad, job);
if (g.score < 80 || b.score > 30 || g.missing.length) { console.error("SCORES", g.score, b.score, g.missing, g.checks, b.checks); process.exit(1); }
console.log("ats check ok", g.score, b.score);
