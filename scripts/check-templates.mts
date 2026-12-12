// Run: npm run check:templates
import { fillTemplate, waLink, waNumber } from "../src/lib/templates.ts";
const eq = (a: unknown, b: unknown, what: string) => { if (a !== b) { console.error("FAIL", what, JSON.stringify(a), "≠", JSON.stringify(b)); process.exit(1); } };
eq(fillTemplate("Hi {name}, {course} is {fee}.", { name: "Ravi", course: "DevOps", fee: "₹4,500" }), "Hi Ravi, DevOps is ₹4,500.", "fill");
eq(fillTemplate("Hi {name}, due {due_date}", { name: "  " }), "Hi there, due the due date", "fallback");
eq(fillTemplate("{unknown}!", {}), "!", "unknown");
eq(waNumber("98765 43210"), "919876543210", "10 digits");
eq(waNumber("+91 98765-43210"), "919876543210", "+91");
eq(waNumber("09876543210"), "919876543210", "leading 0");
eq(waLink("9876543210", "a b&c"), "https://wa.me/919876543210?text=a%20b%26c", "link");
console.log("templates check ok");

import { splitPlan } from "../src/lib/instalments.ts";
const p = splitPlan(650000, 3, "2027-01-31");
eq(p.map((x) => x.amount).join(), "216600,216600,216800", "split amounts");
eq(p.reduce((a, x) => a + x.amount, 0), 650000, "split total");
eq(p.map((x) => x.due_on).join(), "2027-01-31,2027-02-28,2027-03-31", "month-end dates");
eq(splitPlan(100000, 1, "2027-05-10")[0].due_on, "2027-05-10", "single");
eq(splitPlan(120000, 2, "2027-11-15").map((x) => x.due_on).join(), "2027-11-15,2027-12-15", "dates");
console.log("instalments check ok");

import { mapHeaders, parseCsv } from "../src/lib/csv.ts";
const rows = parseCsv('﻿Full Name,Mobile Number,Email Address,College Name,Interested in\r\n"Ravi, K",98765 43210,r@x.in,"JNTU ""H""",DevOps\n\nAsha,9000000001,,,\n"multi\nline",123456,,,');
eq(rows.length, 4, "csv rows");
eq(rows[1][0], "Ravi, K", "quoted comma");
eq(rows[1][3], 'JNTU "H"', "escaped quote");
eq(rows[3][0], "multi\nline", "newline in quotes");
const h = mapHeaders(rows[0]);
eq([h.name, h.phone, h.email, h.college, h.course, h.message].join(), "0,1,2,3,4,-1", "headers");
console.log("csv check ok");

import { progressOf } from "../src/lib/progress-core.ts";
const base = { held: ["s1", "s2", "s3", "s4"], marked: new Set(["s1", "s2", "s3", "s4"]), assignments: ["a1", "a2"], minAttendance: 75 };
let g = progressOf({ ...base, present: new Set(["s1", "s2", "s3"]), subs: new Map([["a1", "approved"], ["a2", "approved"]]) });
eq([g.attendance, g.missedTwo, g.approved, g.completion, g.eligible].join(), "75,false,2,88,true", "eligible");
g = progressOf({ ...base, present: new Set(["s1", "s2"]), subs: new Map([["a1", "approved"], ["a2", "submitted"]]) });
eq([g.attendance, g.missedTwo, g.submitted, g.approved, g.eligible].join(), "50,true,2,1,false", "missed two, not eligible");
g = progressOf({ ...base, marked: new Set(["s1"]), present: new Set(["s1"]), assignments: [], subs: new Map() });
eq([g.attendance, g.taken, g.completion, g.eligible].join(), "100,1,100,true", "only marked sessions count");
g = progressOf({ held: [], marked: new Set(), present: new Set(), assignments: [], subs: new Map(), minAttendance: 75 });
eq([g.attendance, g.completion, g.eligible].join(), ",0,false", "nothing held yet");
console.log("progress check ok");
