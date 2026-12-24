// Payroll maths. Pure (checked by npm run check:templates). Money in paise.
export type Structure = { basic: number; hra: number; special: number; pf: boolean; esi: boolean; pt: boolean; tds: number };
export type Extras = { days: number; lop: number; incentive: number; bonus: number; other: number; tds?: number };
export type Slip = { basic: number; hra: number; special: number; incentive: number; bonus: number; gross: number; pf: number; esi: number; pt: number; tds: number; other_deduction: number; net: number; employer_pf: number; employer_esi: number };

const rupee = (p: number) => Math.round(p / 100) * 100;
const up = (p: number) => Math.ceil(p / 100) * 100;
export const PF_CAP = 15000_00;  // PF is 12% of basic up to ₹15,000 a month (employee and employer)
export const ESI_LIMIT = 21000_00; // ESI applies while the monthly gross is ₹21,000 or less: 0.75% employee, 3.25% employer
// ponytail: Telangana professional tax slabs; make them a setting if there's an office in another state
export const profTax = (gross: number) => (gross > 20000_00 ? 200_00 : gross > 15000_00 ? 150_00 : 0);
export const monthlyGross = (s: Pick<Structure, "basic" | "hra" | "special">) => s.basic + s.hra + s.special;

// One month's payslip: fixed pay for the days paid (days in the month less loss-of-pay days), plus incentive and bonus,
// less PF, ESI, professional tax, TDS and any other deduction.
export function payslip(s: Structure, x: Extras): Slip {
  const f = Math.max(0, x.days - x.lop) / x.days;
  const basic = rupee(s.basic * f), hra = rupee(s.hra * f), special = rupee(s.special * f);
  const gross = basic + hra + special + x.incentive + x.bonus;
  const pfBase = Math.min(basic, PF_CAP), esiOn = s.esi && monthlyGross(s) <= ESI_LIMIT;
  const pf = s.pf ? rupee(pfBase * 0.12) : 0, esi = esiOn ? up(gross * 0.0075) : 0, pt = s.pt ? profTax(gross) : 0, tds = x.tds ?? s.tds;
  return { basic, hra, special, incentive: x.incentive, bonus: x.bonus, gross, pf, esi, pt, tds, other_deduction: x.other, net: gross - pf - esi - pt - tds - x.other,
    employer_pf: pf, employer_esi: esiOn ? up(gross * 0.0325) : 0 };
}
// Yearly cost to the company of a structure: 12 × (gross + employer PF and ESI)
export const ctc = (s: Structure) => { const p = payslip(s, { days: 30, lop: 0, incentive: 0, bonus: 0, other: 0 }); return 12 * (p.gross + p.employer_pf + p.employer_esi); };
export const daysIn = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
export const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const RUN_STATUS: Record<string, [string, string]> = { draft: ["Draft", "created"], final: ["Final · not paid yet", "interested"], paid: ["Paid", "active"] };
