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
      <Hero eyebrow={`${AGENT_LIST.length} specialist agents`} title="Say what you want. It asks what it needs.">
        <p className="mt-5 max-w-2xl leading-relaxed text-ink-300">
          An agent reads your request, works out which tools to run and in what order, and asks
          about the details it cannot safely guess. You approve the plan before anything touches a
          file - and the files themselves never leave your device.
        </p>
      </Hero>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <AgentChat />
      </div>
    </>
  );
}
