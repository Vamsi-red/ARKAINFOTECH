import { markdown } from "../src/lib/markdown.ts";
const html = markdown('## Hello <b>x</b>\n\nPara with **bold** and [link](https://a.com) and [bad](javascript:alert(1)) and <script>alert(1)</script>\n\n- one\n- two\n\n1. a\n2. b\n\n> quote\n\n```\n<tag>\n```');
const must = ["<h2>Hello &lt;b&gt;x&lt;/b&gt;</h2>", "<strong>bold</strong>", 'href="https://a.com"', 'href="#"', "&lt;script&gt;", "<ul><li>one</li><li>two</li></ul>", "<ol><li>a</li><li>b</li></ol>", "<blockquote>quote</blockquote>", "<pre><code>&lt;tag&gt;</code></pre>"];
for (const m of must) if (!html.includes(m)) { console.error("MISSING", m, "\n", html); process.exit(1); }
if (html.includes("<script>") || html.includes("javascript:")) { console.error("UNSAFE"); process.exit(1); }
console.log("markdown check ok");
