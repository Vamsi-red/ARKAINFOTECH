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
