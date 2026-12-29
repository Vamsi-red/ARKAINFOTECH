import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { AI_PER_DAY } from "@/lib/gemini";
import { PageTitle } from "@/components/app/ui";
import MentorChat from "@/components/app/MentorChat";

export const metadata: Metadata = { title: "AI mentor" };
const STARTERS = ["Explain Docker vs a virtual machine simply", "Why does my code give this error?", "Make me a 2-week study plan", "What should a fresher's resume have?"];

export default async function AiMentor() {
  await requireStudent("/portal/ai-mentor");
  return (
    <>
      <PageTitle title="AI mentor" sub={`Your study helper, any time: concepts, code and errors, study plans and interviews. ${AI_PER_DAY} answers a day.`} />
      <div className="max-w-3xl">
        <MentorChat mode="mentor" starters={STARTERS} />
        <p className="muted mt-3 text-xs">The AI can make mistakes: check important answers with your trainer. Don&apos;t share passwords or personal details. Your chat stays in this browser.</p>
      </div>
    </>
  );
}
