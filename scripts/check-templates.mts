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

import { classMark, classPay, matchStatement, parseStatement, statementDate } from "../src/lib/classes.ts";
const cls = { starts_at: "2026-12-24T13:30:00.000Z", minutes: 90, started_at: null as string | null, cancelled_at: null as string | null };
eq(classMark(cls, false, "2026-12-24T13:00:00.000Z").mark, "upcoming", "before the class");
eq(classMark({ ...cls, started_at: "2026-12-24T13:38:00.000Z" }, false, "2026-12-25T00:00:00.000Z").mark, "on_time", "8 minutes is on time");
eq(classMark({ ...cls, started_at: "2026-12-24T13:45:00.000Z" }, true, "2026-12-25T00:00:00.000Z").late, 15, "15 minutes late");
eq(classMark(cls, true, "2026-12-25T00:00:00.000Z").mark, "held", "attendance without Start");
eq(classMark(cls, false, "2026-12-24T14:30:00.000Z").mark, "upcoming", "still running, not marked yet");
eq(classMark(cls, false, "2026-12-24T15:01:00.000Z").mark, "missed", "over, nothing recorded");
eq(classMark({ ...cls, cancelled_at: "2026-12-23T10:00:00.000Z" }, false, "2026-12-25T00:00:00.000Z").mark, "cancelled", "cancelled");
eq(classPay(90, 800_00), 1200_00, "90 min at ₹800/h"); eq(classPay(50, 999_00), 833_00, "pay rounds to the rupee");
eq(statementDate("24/12/2026,UPI"), "2026-12-24", "dd/mm/yyyy"); eq(statementDate("2026-12-03 10:00"), "2026-12-03", "iso"); eq(statementDate("5 Dec 2026"), "2026-12-05", "d Mon yyyy");
eq(statementDate("24-12-26"), "2026-12-24", "dd-mm-yy"); eq(statementDate("no date 123"), null, "no date");
const lines = parseStatement(`Date,Narration,Ref,Withdrawal,Deposit
24/12/2026,UPI/CR/435678901234/PRIYA,435678901234,,"2,500.00"
23/12/2026,NEFT CR ACME,N123,,4050.00
22/12/2026,settlement pay_Abc123XYZ,,,1800.00
21/12/2026,ATM WDL,,500.00,`);
eq(lines.length, 4, "header line skipped"); eq(lines[0].amounts.join(), "250000", "quoted Indian amount, long refs ignored"); eq(lines[1].date, "2026-12-23", "line date");
const pays = [
  { id: "a", amount: 2500_00, day: "2026-12-24", refs: ["UPI 435678901234"] },
  { id: "b", amount: 4050_00, day: "2026-12-21", refs: [] },
  { id: "c", amount: 1800_00, day: "2026-12-10", refs: ["pay_Abc123XYZ"] },
  { id: "d", amount: 500_00, day: "2026-12-21", refs: [] }, { id: "e", amount: 500_00, day: "2026-12-20", refs: [] },
];
const r = matchStatement(lines, pays);
eq(r.matched.map((x) => x.paymentId).sort().join(), "a,b,c", "by UTR, by amount and date, by Razorpay id (any date)");
eq(r.unmatched.length, 1, "two ₹500 payments fit the ATM line: not guessed");
console.log("classes and reconcile check ok");

import { addMonths, ownFile, purchaseState, renewalState } from "../src/lib/ops.ts";
eq([addMonths("2027-01-31", 1), addMonths("2028-01-31", 1), addMonths("2027-11-15", 3), addMonths("2027-03-31", 12)].join(), "2027-02-28,2028-02-29,2028-02-15,2028-03-31", "add months keeps the day or the month's last");
eq([renewalState("2027-01-09", "2027-01-10", 14), renewalState("2027-01-24", "2027-01-10", 14), renewalState("2027-01-25", "2027-01-10", 14)].join(), "overdue,soon,later", "renewal state");
eq(purchaseState({ status: "requested", expense_id: null }), "requested", "waiting");
eq(purchaseState({ status: "approved", expense_id: null }), "to_buy", "approved, not bought");
eq(purchaseState({ status: "approved", expense_id: "e1" }), "bought", "bought once an expense is linked");
eq(purchaseState({ status: "rejected", expense_id: null }), "rejected", "turned down");
const rid = "0b6c3c4e-1111-4222-8333-944455556666";
eq(ownFile(`docs/${rid}/1735-policy.pdf`, "docs", rid), `docs/${rid}/1735-policy.pdf`, "own file kept");
eq(ownFile(`docs/${rid}x/a.pdf`, "docs", rid), null, "another record's folder refused");
eq(ownFile(`tasks/${rid}/a.pdf`, "docs", rid), null, "another folder refused");
eq(ownFile(`docs/${rid}/../../x`, "docs", rid), null, "no climbing out");
console.log("operations check ok");

import { invoiceNo, invoiceTotals, readItems } from "../src/lib/invoices.ts";
const it = [{ description: "Training", sac: "999293", qty: 2, rate: 10000_00 }, { description: "Kit", sac: "", qty: 1, rate: 333_33 }];
const loc = invoiceTotals(it, 18, "36", "36"), out = invoiceTotals(it, 18, "36", "29"), none = invoiceTotals(it, 18, "", "36");
eq(loc.taxable, 20333_33, "taxable"); eq(loc.cgst + loc.sgst, 3660_00, "18% GST rounded to the paisa"); eq(loc.cgst, 1830_00, "half CGST"); eq(loc.igst, 0, "no IGST in-state");
eq(out.igst, 3660_00, "IGST out of state"); eq(out.cgst + out.sgst, 0, "no CGST/SGST out of state"); eq(out.total, loc.total, "same total either way");
eq(none.total, none.taxable, "no GST when we aren't registered");
eq(invoiceTotals([{ description: "x", sac: "", qty: 1, rate: 1_01 }], 18, "36", "36").cgst + invoiceTotals([{ description: "x", sac: "", qty: 1, rate: 1_01 }], 18, "36", "36").sgst, 18, "odd GST split keeps every paisa");
eq(invoiceNo(2026, 7), "ARKA/26-27/0007", "number"); eq(invoiceNo(2099, 12345), "ARKA/99-00/12345", "century wrap");
const form = (o: Record<string, string>) => (k: string) => o[k] ?? "";
eq(readItems(form({})), "Add at least one line.", "empty form");
eq(readItems(form({ rate_2: "500" })), "Line 2 needs a description.", "rate without description");
eq(readItems(form({ item_1: "x", rate_1: "0" })), "Line 1: enter the rate in ₹ (before GST).", "zero rate");
eq(readItems(form({ item_1: "x", rate_1: "5", qty_1: "-1" })), "Line 1: the quantity must be more than 0.", "negative quantity");
eq(JSON.stringify(readItems(form({ item_3: "Workshop", rate_3: "₹1,500.50", sac_3: "99 92" }))), JSON.stringify([{ description: "Workshop", sac: "9992", qty: 1, rate: 1500_50 }]), "rupees to paise, qty 1 by default, blank lines skipped");
console.log("invoices check ok");

import { overLimit, readLimits, readRules } from "../src/lib/rules-core.ts";
const r0 = readRules({});
eq(r0.batch_start.on && r0.fee_before.n === 2 && r0.absent_students.n === 3 && r0.probation.n === 7, true, "defaults: everything on, usual numbers");
const r1 = readRules({ class_today: { on: false }, absent_students: { on: true, n: 5 }, fee_before: { n: 99 }, probation: { n: "x" } });
eq(r1.class_today.on, false, "switched off"); eq(r1.absent_students.n, 5, "number kept"); eq(r1.fee_before.n, 2, "out of range falls back"); eq(r1.probation.n, 7, "junk falls back");
const l = readLimits({ purchase: 500000, expense: -1, refund: "9" });
eq(JSON.stringify(l), JSON.stringify({ purchase: 500000, expense: 0, refund: 0 }), "only whole positive paise kept");
eq(overLimit(l, "purchase", 500001, false), true, "over the limit needs an admin"); eq(overLimit(l, "purchase", 500000, false), false, "at the limit is fine");
eq(overLimit(l, "purchase", 900000, true), false, "admins any amount"); eq(overLimit(l, "expense", 9e9, false), false, "no limit set");
console.log("rules check ok");

import { build, readSpec, specQuery, fromQuery } from "../src/lib/report-builder.ts";
import { has, areasOf } from "../src/lib/roles.ts";
{
  const s0 = readSpec({ src: "nope", from: "2026-13-01", g: "name", c: ["status", "bogus"], f: "phone", v: "x" });
  eq(s0.source + s0.from + s0.group + s0.cols.join() + s0.f, "leadsstatus", "unknown source, bad date, non-group field, unknown column and filter all fall back");
  const s1 = readSpec({ src: "payments", from: "2026-12-31", to: "2026-12-01", g: "method" });
  eq(s1.from + "|" + s1.to, "2026-12-01|2026-12-31", "reversed dates swap");
  eq(specQuery(readSpec(fromQuery(new URLSearchParams(specQuery(s1))))), specQuery(s1), "query round trip");
  const rows = [{ method: "UPI", amount: 10000, gst: 0, status: "paid" }, { method: "Cash", amount: 5000, gst: 0, status: "paid" }, { method: "UPI", amount: 2500, gst: 0, status: "failed" }];
  const r1 = build(rows, s1);
  eq(JSON.stringify(r1.rows), JSON.stringify([["UPI", 2, 12500, 0], ["Cash", 1, 5000, 0]]), "grouped: count and totals, biggest first");
  eq(JSON.stringify(r1.total), JSON.stringify(["Total", 3, 17500, 0]), "grand total");
  const r2 = build(rows, { ...s1, group: "", cols: ["method", "amount"], f: "status", v: "paid" });
  eq(JSON.stringify(r2.rows) + r2.matched, JSON.stringify([["UPI", 10000], ["Cash", 5000]]) + 2, "filtered row list");
  const r3 = build([{ month: "2026-12" }, { month: "2026-11" }, { month: "2026-12" }], { ...readSpec({ src: "tasks" }), group: "month" });
  eq(r3.rows.map((r) => r[0]).join(), "2026-11,2026-12", "months in date order");
}
eq(has({ role: "trainer", extra_roles: ["hr"] }, "hr") && has({ role: "hr", extra_roles: [] }, "hr"), true, "main role or extra area");
eq(has({ role: "student", extra_roles: ["hr"] }, "hr"), false, "a removed person keeps no extra area");
eq(areasOf({ role: "counsellor", extra_roles: ["accounts", "counsellor", "bogus"] }).join(), "counsellor,accounts", "areas: main first, no repeats or unknowns");
console.log("builder and roles check ok");

import { maskBank, openUrl, againUrl } from "../src/lib/sensitive-core.ts";
eq(maskBank("HDFC A/c 50100012345678, IFSC HDFC0001234"), "HDFC A/c ••••5678, IFSC HDFC0001234", "bank account masked, IFSC kept");
eq(maskBank("ravi.kumar@okhdfcbank"), "ra•••@okhdfcbank", "UPI id masked");
eq(maskBank("Cash only"), "Cash only", "nothing to mask");
eq(maskBank("9876543210@ybl"), "98•••@ybl", "phone-number UPI id masked");
eq(openUrl("staff-files", "staff/a b/1-x.pdf", "/hr/employees/1#documents"), "/open?b=staff-files&p=staff%2Fa%20b%2F1-x.pdf&back=%2Fhr%2Femployees%2F1%23documents", "open link encodes path and back");
eq(againUrl("/payslip/1"), "/login?again=1&next=%2Fpayslip%2F1", "sign in again link");
console.log("sensitive check ok");

import { clock, hm, streaks, lastDays, byModule, accessOpen, ownPath, badges, points, addDays, leitner, planPace, monthGrid, shiftMonth, skillScores, pctOf, lessonsWatchedAll, toVtt, classOn } from "../src/lib/lms-core.ts";
eq(clock(222), "3:42", "clock minutes");
eq(clock(3723), "1:02:03", "clock hours");
eq(hm(7800), "2h 10m", "hours and minutes");
eq(hm(600), "10m", "minutes only");
eq(JSON.stringify(streaks(["2026-12-23", "2026-12-24", "2026-12-25"], "2026-12-25")), '{"current":3,"best":3}', "streak up to today");
eq(JSON.stringify(streaks(["2026-12-20", "2026-12-21", "2026-12-24"], "2026-12-25")), '{"current":1,"best":2}', "not done today yet keeps yesterday's streak");
eq(JSON.stringify(streaks(["2026-12-20"], "2026-12-25")), '{"current":0,"best":1}', "broken streak");
eq(JSON.stringify(streaks(["2026-02-28", "2026-03-01"], "2026-03-01")), '{"current":2,"best":2}', "streak across a month end");
eq(lastDays("2026-03-02", 3).join(","), "2026-02-28,2026-03-01,2026-03-02", "last days");
eq(byModule([{ k: 1, module: "A" }, { k: 2, module: null }, { k: 3, module: "A" }]).map((g) => `${g.name}:${g.lessons.map((l) => l.k).join("")}`).join(" "), "A:13 Lessons:2", "lessons grouped by module in first-seen order");
const lmsBase = { held: [], present: new Set<string>(), marked: new Set<string>(), assignments: [], subs: new Map<string, string>(), minAttendance: 75 };
eq(progressOf({ ...lmsBase, lessons: { watched: 1, total: 4 } }).completion, 25, "self-paced: lessons alone");
eq(progressOf({ ...lmsBase, assignments: ["a"], subs: new Map([["a", "approved"]]), lessons: { watched: 0, total: 2 } }).completion, 50, "assignments and lessons averaged");
eq(progressOf({ ...lmsBase, held: ["s"], marked: new Set(["s"]), present: new Set(["s"]) }).completion, 100, "attendance alone");
eq(accessOpen(null, "2027-01-10") && accessOpen("2027-01-10", "2027-01-10") && !accessOpen("2027-01-09", "2027-01-10"), true, "access: lifetime, last day open, day after closed");
eq(ownPath("u1/a.png", "u1") && !ownPath("u2/a.png", "u1") && !ownPath("u1/../u2/a.png", "u1") && !ownPath("u1/" + "x".repeat(300), "u1"), true, "ownPath: own folder only");
eq(points(3, 1, [80, 50.4]), 30 + 50 + 130, "points: 10 a lesson, 50 approved work, test %");
eq(points(3, 1, [80, 50.4], 2), 30 + 20 + 50 + 130, "points: 10 a class attended");
{ const zero = badges({ lessons: 0, bestStreak: 0, notes: 0, approved: 0, testsPassed: 0, perfect: 0, completed: 0, hours: 0 });
  const some = badges({ lessons: 12, bestStreak: 8, notes: 0, approved: 1, testsPassed: 0, perfect: 0, completed: 0, hours: 0.5 });
  eq(zero.earned === 0 && zero.next?.name === "First lesson", true, "badges: none yet, next is the first lesson");
  eq(!!some.all.find((b) => b.name === "10 lessons")?.got && !!some.all.find((b) => b.name === "7-day streak")?.got && !some.all.find((b) => b.name === "50 lessons")?.got, true, "badges: earned by count and best streak"); }
eq(addDays("2026-12-30", 3), "2027-01-02", "addDays across a year");
eq(JSON.stringify(leitner(null, true, "2027-01-01")), '{"box":1,"due_on":"2027-01-02"}', "new card known: box 1, tomorrow");
eq(JSON.stringify(leitner(4, true, "2027-01-01")), '{"box":5,"due_on":"2027-01-17"}', "box 4 known: box 5, 16 days");
eq(JSON.stringify(leitner(5, true, "2027-01-01")), '{"box":5,"due_on":"2027-01-17"}', "box 5 stays 5");
eq(JSON.stringify(leitner(3, false, "2027-01-01")), '{"box":1,"due_on":"2027-01-01"}', "again: box 1, today");
eq(JSON.stringify(planPace(10, "2027-01-01", "2027-01-29")), '{"perWeek":3,"weeks":4,"finish":"2027-01-29"}', "10 lessons in 4 weeks: 3 a week");
eq(JSON.stringify(planPace(7, "2027-01-01", null)), '{"perWeek":3,"weeks":3,"finish":"2027-01-22"}', "no target: 3 a week");
eq(planPace(5, "2027-01-01", "2026-12-01").perWeek, 3, "past target falls back to the pace");
eq(planPace(0, "2027-01-01", null).perWeek, 0, "nothing left");
eq(planPace(1, "2027-01-01", null).perWeek, 1, "never more a week than are left");
{ const g = monthGrid("2027-02"); eq(g[0][0], "2027-02-01", "Feb 2027 starts on a Monday"); eq(g.length, 4, "Feb 2027 is 4 weeks"); eq(g.flat().filter(Boolean).length, 28, "28 days"); }
{ const g = monthGrid("2027-01"); eq(g[0][4], "2027-01-01", "1 Jan 2027 is a Friday"); eq(g.flat().length % 7, 0, "whole weeks"); }
eq(shiftMonth("2027-01", -1), "2026-12", "previous month across a year"); eq(shiftMonth("2026-12", 1), "2027-01", "next month");
{ const r = skillScores([{ id: "a", skill: "Linux", answer: 1 }, { id: "b", skill: "Linux", answer: 0 }, { id: "c", skill: "Docker", answer: 2 }], { a: 1, b: 2, c: 2 });
  eq(JSON.stringify(r), '{"scores":{"Linux":[1,2],"Docker":[1,1]},"right":2,"total":3}', "skill scores per skill"); eq(pctOf(r.scores.Linux), 50, "skill percent"); eq(pctOf(undefined), null, "no score"); }
eq(lessonsWatchedAll(["a", "b"], ["b", "a", "c"]) && !lessonsWatchedAll(["a", "b"], ["a"]) && !lessonsWatchedAll([], []), true, "all lessons watched");
eq(toVtt("\uFEFF1\r\n00:00:01,000 --> 00:00:04,500\r\nHello\r\n"), "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.500\nHello\n", "srt to vtt");
eq(toVtt("WEBVTT\n\n00:01.000 --> 00:02.000\nHi"), "WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n", "vtt kept");
eq(toVtt("just some text"), null, "no timings");
{ const s = { starts_at: "2027-01-01T10:00:00Z", minutes: 60, cancelled_at: null }, at = (iso: string) => classOn(s, Date.parse(iso));
  eq([at("2027-01-01T09:44:00Z"), at("2027-01-01T09:46:00Z"), at("2027-01-01T11:14:00Z"), at("2027-01-01T11:16:00Z"), classOn({ ...s, cancelled_at: "x" }, Date.parse("2027-01-01T10:10:00Z"))].join(), "false,true,true,false,false", "class on window"); }
console.log("lms check ok");

import { fillerCounts, readReport } from "../src/lib/interview.ts";
{
  const r = readReport('```json\n{"rating": 4.4, "areas": {"technical": 9, "communication": 3}, "summary": " You did well. ", "strengths": ["Clear intro", "", 5], "improve": ["Docker networking"], "answers": [{"question": "Tell me about yourself", "rating": 0, "note": "Good"}, {"note": "no question"}]}\n```')!;
  eq(r.rating, 4, "report: rating rounded");
  eq(r.verdict, "Ready for interviews", "report: verdict from rating");
  eq(r.summary, "You did well.", "report: summary trimmed");
  eq(JSON.stringify(r.areas), JSON.stringify([["Technical knowledge", 5], ["Communication", 3], ["Problem solving", 1], ["Confidence", 1], ["Fluency", 1]]), "report: areas clamped 1-5");
  eq(JSON.stringify(r.strengths), JSON.stringify(["Clear intro"]), "report: empty and non-text points dropped");
  eq(r.answers.length, 1, "report: answers need a question");
  eq(r.answers[0].rating, 1, "report: answer rating clamped");
  eq(readReport("not json"), null, "report: bad JSON");
  eq(readReport('{"rating": 3}'), null, "report: no summary");
  eq(JSON.stringify(fillerCounts(["Umm, so I, uh, used Docker, you know. Uh, I like Kubernetes.", "Hmm, yeah, like, basically uhh I mean CI."])),
    JSON.stringify([["uh", 3], ["um", 1], ["hmm", 1], ["yeah", 1], ["you know", 1], ["I mean", 1], ["basically", 1], ["like", 1]]), "fillers: counted, 'I like' skipped");
  eq(fillerCounts(["Docker runs containers."]).length, 0, "fillers: none");
}
console.log("interview check ok");

// Coding practice: output compared line by line, ignoring line-end spaces and blank lines around it; points add up.
import { pointsFor, same, tidy } from "../src/lib/practice.ts";
eq(same("ERROR 2  \nINFO 2\n\n", "ERROR 2\nINFO 2"), true, "practice: trailing spaces and blank lines ignored");
eq(same("\r\n1\r\n2\r\n", "1\n2"), true, "practice: Windows line ends");
eq(same("1 2", "1  2"), false, "practice: inner spaces count");
eq(same("Yes", "yes"), false, "practice: case counts");
eq(tidy("  a\n b  \n"), "  a\n b", "practice: leading spaces kept");
eq(pointsFor("hard") + pointsFor("easy") + pointsFor("nope"), 40, "practice: points per level");
eq(points(1, 0, [], 0, 30), 40, "points: coding practice added");
console.log("practice check ok");
