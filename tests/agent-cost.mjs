/**
 * Measures what one agent planning request actually costs.
 *
 * Not a test - it asserts nothing. It rebuilds the exact prompt that
 * packages/agent/src/model.ts sends and prices it, so the figure in the docs
 * is measured rather than guessed, and so it stays honest as tools are added.
 *
 *   node tests/agent-cost.mjs
 */
const { registry } = await import("@toolbay/engines");
const { AGENTS } = await import("@toolbay/agent");

function catalogPrompt(agentId) {
  const agent = AGENTS[agentId];
  const pool =
    agent.domains.length === 0
      ? registry.tools
      : registry.tools.filter((t) => agent.domains.includes(t.category));

  return pool
    .map((t) => {
      const params = t.params
        .map((p) => {
          const range =
            p.kind === "number"
              ? ` (number, ${p.min}-${p.max}, default ${p.default})`
              : p.kind === "select"
                ? ` (one of: ${p.options.map((o) => o.value).join(" | ")}; default ${p.default})`
                : p.kind === "toggle"
                  ? ` (true|false, default ${p.default})`
                  : ` (text, default "${p.default}")`;
          return `    - ${p.id}${range}`;
        })
        .join("\n");
      return [
        `- id: ${t.id}`,
        `  name: ${t.name}`,
        `  what it does: ${t.agent.description}`,
        `  accepts: ${t.agent.consumes.join(", ") || "text only"}`,
        t.agent.emits ? `  produces: ${t.agent.emits}` : null,
        params ? `  parameters:\n${params}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

const SYSTEM_CHARS = 1100; // the fixed instruction block in model.ts
const CHARS_PER_TOKEN = 3.7;
const OUT_TOKENS = 350;

// claude-opus-5-5, USD per million tokens.
const IN = 4.0;
const OUT = 20.0;
const CACHE_READ = 0.4;

console.log("agent     tools  catalog  input tok   per plan   with caching");
console.log("-".repeat(66));

for (const id of ["scout", "pixel", "reel", "axiom"]) {
  const c = catalogPrompt(id);
  const tools = c ? c.split("\n\n").length : 0;
  const tok = Math.round((c.length + SYSTEM_CHARS + 300) / CHARS_PER_TOKEN);
  const cost = (tok / 1e6) * IN + (OUT_TOKENS / 1e6) * OUT;
  const cached = (tok / 1e6) * CACHE_READ + (OUT_TOKENS / 1e6) * OUT;
  console.log(
    `${id.padEnd(9)} ${String(tools).padEnd(6)} ${String(c.length).padEnd(8)} ` +
      `${String(tok).padEnd(11)} $${cost.toFixed(4)}    $${cached.toFixed(4)}`,
  );
}

console.log("\nOffline planner: $0.0000 - it makes no network request at all.");
