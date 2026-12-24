import { playerFor } from "../src/lib/video.ts";
const cases: [string, string, string][] = [
  ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", "iframe", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
  ["https://youtu.be/dQw4w9WgXcQ?si=x", "iframe", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
  ["https://m.youtube.com/shorts/dQw4w9WgXcQ", "iframe", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"],
  ["https://vimeo.com/76979871", "iframe", "https://player.vimeo.com/video/76979871"],
  ["https://drive.google.com/file/d/1AbC_d-9/view?usp=sharing", "iframe", "https://drive.google.com/file/d/1AbC_d-9/preview"],
  ["https://www.loom.com/share/abc123def", "iframe", "https://www.loom.com/embed/abc123def"],
  ["https://cdn.example.com/class1.mp4", "video", "https://cdn.example.com/class1.mp4"],
  ["https://zoom.us/rec/share/xyz", "link", "https://zoom.us/rec/share/xyz"],
  ["https://www.youtube.com/watch?v=%22%3E%3Cscript%3E", "link", "https://www.youtube.com/watch?v=%22%3E%3Cscript%3E"],
  ["javascript:alert(1)", "link", "javascript:alert(1)"],
  ["not a url", "link", "not a url"],
];
for (const [url, kind, src] of cases) { const p = playerFor(url); if (p.kind !== kind || p.src !== src) { console.error("WRONG", url, p); process.exit(1); } }
console.log("video check ok");
