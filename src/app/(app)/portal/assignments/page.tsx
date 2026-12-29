import type { Metadata } from "next";
import WorkList from "./WorkList";

export const metadata: Metadata = { title: "Assignments" };
export default function Assignments() { return <WorkList kind="assignment" />; }
