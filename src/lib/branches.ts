// Branches (streams) that group tracks/domains on the registration form, e.g. CSE / IT → Data Science, DevOps.
// ponytail: fixed list in code; a branches table if staff need to add new ones themselves.
export const BRANCHES = ["CSE / IT", "ECE", "EEE", "Mechanical", "Civil", "Medical", "BBA / MBA"] as const;
export const DEFAULT_BRANCH = BRANCHES[0];
export const branchOf = (b: string | null | undefined) => (BRANCHES as readonly string[]).includes(b ?? "") ? b! : DEFAULT_BRANCH;
