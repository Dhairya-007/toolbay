import { AGENT_LIST } from "@toolbay/agent";
import { BRAND } from "@toolbay/toolkit";
import { Hero } from "../components/Layout.tsx";
import { AgentChat } from "../components/AgentChat.tsx";
import { useSeo } from "../lib/seo.ts";

export function Agents() {
  useSeo({
    title: `AI Agents That Chain Local Tools | ${BRAND.shortName}`,
    description:
      "Describe what you want and a specialist agent picks the tools, asks about anything ambiguous, and shows the plan before running. Your files stay on your device.",
    path: "/agents",
    keywords: [
      "ai file processing agent", "agent that chains tools", "local ai image workflow",
      "batch processing agent", "claude agent file tools",
    ],
  });

  return (
    <>
      <Hero
        index={`${AGENT_LIST.length} specialists`}
        title="Say what you want. It asks what it needs."
        lead="An agent reads your request, works out which tools to run and in what order, and asks about the details it cannot safely guess. You approve the plan before anything touches a file - and the files themselves never leave your device."
      />
      <div className="mx-auto max-w-[76rem] px-6 py-14 lg:px-10">
        <AgentChat />
      </div>
    </>
  );
}
