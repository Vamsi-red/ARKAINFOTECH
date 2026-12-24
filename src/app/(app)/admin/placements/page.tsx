import { redirect } from "next/navigation";

// Placed-student records moved to the Placements portal (admins open it from the sidebar).
export default function Placements() { redirect("/placement-cell/placed"); }
