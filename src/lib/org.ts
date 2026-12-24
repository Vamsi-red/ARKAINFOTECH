// Employee details shared by the admin screens and the org chart.
export const EMPLOYMENT_TYPES = { full_time: "Full-time", part_time: "Part-time", intern: "Intern", contract: "Contract" } as const;
export const EMPLOYMENT_STATUS = { probation: "On probation", active: "Active", notice: "Serving notice" } as const;
export const ROLE_LABEL: Record<string, string> = { admin: "Admin", manager: "Content manager", counsellor: "Sales", trainer: "Trainer", hr: "HR", accounts: "Accounts" };
