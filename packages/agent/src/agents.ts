import type { AgentDef } from "./types.ts";

/**
 * Four agents rather than one.
 *
 * A single general agent has to carry every tool's vocabulary in one prompt,
 * and in practice it asks worse questions because it cannot assume anything
 * about the domain. Splitting by domain lets each agent ask the two or three
 * questions that actually matter for its own tools - "crop or pad?" is a real
 * question for video and meaningless for maths - and keeps the offline planner
 * tractable, since each agent only has to match against its own verbs.
 *
 * Scout is the router. It does no work itself; it reads the request and the
 * attached files and hands off. When a request spans domains (a video to GIF,
 * then the GIF compressed) Scout keeps ownership and chains across agents.
 */
export const AGENTS: Record<string, AgentDef> = {
  scout: {
    id: "scout",
    name: "Scout",
    role: "Works out what you want and hands it to the right specialist",
    accent: "violet",
    domains: [],
    examples: [
      "Take these photos, strip the GPS data and resize them to 1600px",
      "Turn this clip into a GIF under 2 MB",
      "Make a favicon set from this logo",
    ],
  },
  pixel: {
    id: "pixel",
    name: "Pixel",
    role: "Images - compress, convert, crop, watermark, redact",
    accent: "amber",
    domains: ["image"],
    examples: [
      "Compress these for a web page, under 200 KB each",
      "Remove the location data from this photo before I post it",
      "Crop all of these to square and add my name in the corner",
    ],
  },
  reel: {
    id: "reel",
    name: "Reel",
    role: "Video - trim, compress, convert, GIFs, audio",
    accent: "sky",
    domains: ["video"],
    examples: [
      "Cut the first 30 seconds out of this and compress it",
      "Make this vertical for Reels",
      "Pull the audio out as an MP3",
    ],
  },
  axiom: {
    id: "axiom",
    name: "Axiom",
    role: "Maths - expressions, calculus, matrices, units",
    accent: "emerald",
    domains: ["math"],
    examples: [
      "Differentiate x^3 * sin(x) and check it",
      "Invert [[4,7,2],[3,6,1],[2,5,3]] and show the row operations",
      "How many GiB is 2.5 TB?",
    ],
  },
};

export const AGENT_LIST = [AGENTS["scout"]!, AGENTS["pixel"]!, AGENTS["reel"]!, AGENTS["axiom"]!];
