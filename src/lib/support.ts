// Labels shared by the student portal and the admin side.
export const DOC_KINDS = { id_proof: "ID proof (Aadhaar, PAN…)", photo: "Passport photo", marksheet: "Marksheet", degree: "Degree certificate", resume: "Resume", other: "Other" } as const;
export type DocKind = keyof typeof DOC_KINDS;
export const TICKET_TOPICS = { course: "Course or classes", payment: "Fees and payments", technical: "Login or website problem", certificate: "Certificate", other: "Something else" } as const;
export type TicketTopic = keyof typeof TICKET_TOPICS;
export const TICKET_STATUS: Record<string, [string, string]> = {
  open: ["Waiting for reply", "bg-amber-50 text-amber-800"], answered: ["Answered", "bg-emerald-50 text-emerald-700"], closed: ["Resolved", "bg-mist text-slate-600"],
};
