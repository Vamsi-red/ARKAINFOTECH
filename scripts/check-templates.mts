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

import { periodOf, quarterOf, spread } from "../src/lib/periods.ts";
const q3 = periodOf("2026-Q3");
eq(q3.months.join(), "2026-10-01,2026-11-01,2026-12-01", "quarter months");
eq(q3.to, "2027-01-01T00:00:00+05:30", "quarter end");
eq(periodOf("2026-Q1").prev, "2025-Q4", "quarter before Q1");
const fy = periodOf("FY2026");
eq([fy.months[0], fy.months[11], fy.prev, fy.to].join(), "2026-04-01,2027-03-01,FY2025,2027-04-01T00:00:00+05:30", "financial year");
eq(periodOf("2026-01-01").prev, "2025-12-01", "month before January");
eq(periodOf("junk").kind, "month", "anything else is this month");
eq([quarterOf("2027-02-01"), quarterOf("2026-04-01")].join(), "2026-Q4,2026-Q1", "quarter of a month");
eq(spread(15, 4, 1).join(), "3,4,4,4", "odd enrolments go to later months");
eq(spread(1000000, 3, 100).join(), "333300,333300,333400", "whole rupees");
eq(spread(0, 2, 100).join(), "0,0", "nothing to spread");
console.log("periods check ok");

import { smsLink } from "../src/lib/templates.ts";
eq(smsLink("98765 43210", "Hi Ravi & co"), "sms:+919876543210?&body=Hi%20Ravi%20%26%20co", "sms link");
console.log("sms check ok");

import { daysToBirthday } from "../src/lib/org.ts";
eq(daysToBirthday("1998-12-24", "2026-12-24"), 0, "birthday today");
eq(daysToBirthday("1998-01-02", "2026-12-24"), 9, "birthday after new year");
eq(daysToBirthday("1998-12-23", "2026-12-24"), 364, "birthday just gone");
eq(daysToBirthday("2000-02-29", "2027-02-27"), 2, "29 Feb in a common year is 1 Mar");
console.log("birthday check ok");

import { ctc, daysIn, payslip, profTax } from "../src/lib/payroll.ts";
const st = { basic: 15000_00, hra: 6000_00, special: 4000_00, pf: true, esi: true, pt: true, tds: 0 };
const full = payslip(st, { days: 31, lop: 0, incentive: 0, bonus: 0, other: 0 });
eq(full.gross, 25000_00, "gross"); eq(full.pf, 1800_00, "PF 12% of basic, capped"); eq(full.esi, 0, "no ESI above ₹21,000"); eq(full.pt, 200_00, "PT top slab");
eq(full.net, 25000_00 - 1800_00 - 200_00, "net");
const lop = payslip(st, { days: 30, lop: 3, incentive: 2000_00, bonus: 0, other: 500_00 });
eq(lop.basic, 13500_00, "basic for 27 of 30 days"); eq(lop.gross, 13500_00 + 5400_00 + 3600_00 + 2000_00, "gross with incentive");
eq(lop.pf, 1620_00, "PF on earned basic"); eq(lop.net, lop.gross - 1620_00 - 200_00 - 500_00, "net with other deduction");
const small = payslip({ basic: 10000_00, hra: 4000_00, special: 0, pf: true, esi: true, pt: true, tds: 0 }, { days: 31, lop: 0, incentive: 0, bonus: 0, other: 0 });
eq(small.esi, 105_00, "ESI 0.75% rounded up"); eq(small.employer_esi, 455_00, "employer ESI 3.25%"); eq(small.pt, 0, "no PT at ₹14,000");
eq(profTax(1600000), 150_00, "PT middle slab"); eq(daysIn("2027-02"), 28, "Feb days"); eq(ctc(st), 12 * (25000_00 + 1800_00), "CTC");
eq(payslip({ ...st, pf: false, pt: false, tds: 1000_00 }, { days: 31, lop: 31, incentive: 0, bonus: 0, other: 0 }).net, -1000_00, "whole month unpaid");
console.log("payroll check ok");

import { canApply, forCourses, lpa, median, standing } from "../src/lib/placements.ts";
eq(standing(null, false, []), "not_yet", "not eligible until a course is done");
eq(standing(null, true, []), "eligible", "eligible after completing a course");
eq(standing("eligible", false, [{ status: "applied" }]), "applied", "marked eligible early and applied");
eq(standing(null, true, [{ status: "rejected" }, { status: "interview" }]), "interviewing", "most advanced application wins");
eq(standing("opted_out", true, [{ status: "offered" }]), "opted_out", "opting out hides an offer in progress");
eq(standing("opted_out", true, [{ status: "placed" }]), "placed", "placed stays placed");
eq(standing("not_eligible", true, []), "not_eligible", "team override");
eq(canApply("offered") && !canApply("placed") && !canApply("not_yet"), true, "who can apply");
eq(forCourses([], ["a"]) && forCourses(["a", "b"], ["b"]) && !forCourses(["a"], ["c"]), true, "opening courses");
eq(lpa(450000_00), "₹4.5 LPA", "package"); eq(lpa(1200000_00), "₹12 LPA", "whole LPA"); eq(median([3, 1, 2, 10]), 3, "median even"); eq(median([5, 1, 9]), 5, "median odd");
console.log("placements check ok");
