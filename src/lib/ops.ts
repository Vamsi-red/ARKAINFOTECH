// Operations: purchase requests, the issue desk and documents. Pure (also used by the check script).
export const ISSUE_AREA = { it: "IT and internet", facilities: "Building and facilities", equipment: "Equipment", supplies: "Supplies", other: "Something else" } as const;
export const ISSUE_STATUS = { open: ["Open", "bg-amber-50 text-amber-800"], doing: ["Being fixed", "bg-indigo-50 text-indigo-700"], resolved: ["Resolved", "bg-emerald-50 text-emerald-700"] } as const;
export const DOC_CATEGORY = { policy: "Policy", form: "Form", template: "Template", guide: "Guide", company: "Company document", other: "Other" } as const;
export type IssueArea = keyof typeof ISSUE_AREA;
export type DocCategory = keyof typeof DOC_CATEGORY;

// A purchase request's state: bought once an expense is linked (deleting that expense puts it back to "to buy").
type Req = { status: string; expense_id: string | null };
export const purchaseState = (p: Req) => p.expense_id ? "bought" : p.status === "approved" ? "to_buy" : p.status;
export const PURCHASE_STATE: Record<string, [string, string]> = {
  requested: ["Waiting for approval", "bg-amber-50 text-amber-800"], to_buy: ["Approved · to buy", "bg-indigo-50 text-indigo-700"], bought: ["Bought", "bg-emerald-50 text-emerald-700"],
  rejected: ["Turned down", "bg-red-50 text-red-700"], cancelled: ["Cancelled", "bg-slate-100 text-slate-600"],
};
// Files for a record live under <folder>/<record id>/…; anything else in a form is ignored.
export const ownFile = (path: string, folder: "docs" | "purchases" | "issues", id: string) =>
  path.startsWith(`${folder}/${id}/`) && path.length <= 300 && !path.includes("..") ? path : null;
