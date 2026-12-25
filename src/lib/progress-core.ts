// Pure progress maths for one student in one batch. Used by the batch hub, student page, portal and auto-certificates.
export type ProgressInput = {
  held: string[];                      // session ids already held, oldest first
  present: Set<string>;                // session ids this student attended
  marked: Set<string>;                 // session ids where attendance was taken for this student
  assignments: string[];               // assignment ids in the batch
  subs: Map<string, string>;           // this student's submissions: assignment id → status
  minAttendance: number;               // % needed for a certificate
  lessons?: { watched: number; total: number }; // videos and recordings ticked as watched
};
export function progressOf(p: ProgressInput) {
  const taken = p.held.filter((s) => p.marked.has(s));
  const attended = taken.filter((s) => p.present.has(s)).length;
  const attendance = taken.length ? Math.round((attended / taken.length) * 100) : null;
  const lastTwo = taken.slice(-2);
  const missedTwo = lastTwo.length === 2 && lastTwo.every((s) => !p.present.has(s));
  const submitted = p.assignments.filter((a) => p.subs.has(a)).length;
  const approved = p.assignments.filter((a) => p.subs.get(a) === "approved").length;
  // completion: the average of what this batch has: attendance, assignments approved, lessons watched
  const parts = [...(taken.length ? [attendance ?? 0] : []), ...(p.assignments.length ? [Math.round((approved / p.assignments.length) * 100)] : []),
    ...(p.lessons?.total ? [Math.round((p.lessons.watched / p.lessons.total) * 100)] : [])];
  const completion = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
  const eligible = taken.length > 0 && (attendance ?? 0) >= p.minAttendance && approved === p.assignments.length;
  return { attended, taken: taken.length, attendance, missedTwo, submitted, approved, total: p.assignments.length, completion, eligible,
    lessonsWatched: p.lessons?.watched ?? 0, lessonsTotal: p.lessons?.total ?? 0 };
}
export type Progress = ReturnType<typeof progressOf>;
