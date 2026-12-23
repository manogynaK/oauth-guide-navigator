// Picks the research backend. LLM_PROVIDER=groq|anthropic overrides; otherwise
// Groq (free tier) if GROQ_API_KEY is set, else Claude if ANTHROPIC_API_KEY is set.
export function activeProvider() {
  const forced = (process.env.LLM_PROVIDER || "").toLowerCase();
  if (forced === "groq" || forced === "anthropic") return forced;
  if (process.env.GROQ_API_KEY) return "groq";
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "anthropic";
  return null;
}

export async function generateGuide(query, emit, opts) {
  const p = activeProvider();
  if (p === "groq") return (await import("./groq-agent.js")).generateGuideGroq(query, emit, opts);
  if (p === "anthropic") return (await import("./agent.js")).generateGuideClaude(query, emit, opts);
  throw new Error("No model provider configured (set GROQ_API_KEY or ANTHROPIC_API_KEY).");
}
