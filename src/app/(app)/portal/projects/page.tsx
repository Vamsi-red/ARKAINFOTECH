import type { Metadata } from "next";
import WorkList from "../assignments/WorkList";

export const metadata: Metadata = { title: "Projects" };
export default function Projects() { return <WorkList kind="project" />; }
