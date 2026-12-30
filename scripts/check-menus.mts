// Run: npm run check:menus
import { INSIDE, MENUS, STUDENT_MENU, canOpen, menuFor, sectionChoices } from "../src/lib/menus.ts";
const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error("FAIL", what, JSON.stringify(a), "≠", JSON.stringify(b)); process.exit(1); } };
const blog = ["/manager/blog"];
eq(canOpen("/manager/courses", undefined), true, "no sections: everything");
eq(canOpen("/manager/courses", []), true, "empty sections: everything");
eq(canOpen("/manager/blog", blog), true, "ticked page");
eq(canOpen("/manager/blog/123", blog), true, "page under a ticked page");
eq(canOpen("/manager/courses", blog), false, "other page of a narrowed portal");
eq(canOpen("/manager/blogger", blog), false, "a prefix is not the page");
for (const p of ["/manager", "/manager/work", "/manager/me", "/manager/search"]) eq(canOpen(p, blog), true, `always open ${p}`);
eq(canOpen("/trainer/reports", blog), true, "portal with nothing ticked stays open");
eq(canOpen("/placement-cell/openings", ["/placement-cell/companies"]), false, "dashed portal narrowed");
eq(canOpen("/courses/devops", blog), true, "public pages untouched");
eq(canOpen("/manager/courses", "nonsense"), true, "bad data: no narrowing");
eq(menuFor("manager", { me: true, sections: blog }).map((x) => (typeof x === "string" ? x : x[1])), ["Dashboard", "My Work", "Website", "Blog", "Me", "My HR"], "narrowed menu drops empty groups");
eq(menuFor("counsellor", { me: true, lead: false }).some((x) => typeof x !== "string" && x[0] === "/sales/team"), false, "team pages for leaders only");
eq(menuFor("hr", { me: false }).some((x) => typeof x !== "string" && x[0] === "/hr/me"), false, "no My HR for admins");
eq(sectionChoices("manager").flatMap((g) => g.items.map(([h]) => h)).includes("/manager/work"), false, "always-open pages aren't choices");
// one page, one portal: no menu repeats a page within itself, and website and job pages live only in Content and HR
for (const [a, nav] of Object.entries(MENUS)) { const hrefs = nav.flatMap((x) => (typeof x === "string" ? [] : [x[0]])); eq(hrefs.length, new Set(hrefs).size, `no repeats in ${a}`); }
eq(MENUS.admin.some((x) => typeof x !== "string" && /\/(blog|jobs|media|content)$/.test(x[0])), false, "admin menu has no website pages");
// a page opened from inside another is out of the menu, and the page it sits in is in it
const all = [STUDENT_MENU, ...Object.values(MENUS)].flat().flatMap((x) => (typeof x === "string" ? [] : [x[0]]));
for (const [page, parent] of Object.entries(INSIDE)) eq([all.includes(page), all.includes(parent)], [false, true], `inside ${page}`);
eq([canOpen("/manager/calendar", ["/manager/batches"]), canOpen("/manager/calendar", ["/manager/blog"])], [true, false], "page inside a ticked page");
console.log("menus check ok");
