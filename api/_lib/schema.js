// The guide schema: one source of truth for library guides, the live agent's
// output (it is the agent's `submit_guide` tool input) and the UI.
import { z } from "zod";

const Owner = z
  .enum(["agent", "you", "shared"])
  .describe("agent = an AI agent can do this without your accounts; you = needs your login, legal entity, payment or judgment; shared = agent prepares, you submit");

const EvidenceRefs = z
  .array(z.string())
  .describe("ids from the evidence list that support this item; empty if unsupported (then say so in uncertainties)");

const Step = z.object({
  title: z.string(),
  detail: z.string().describe("Concrete instruction: where to click / what to enter / what value. 1-4 sentences."),
  owner: Owner,
  link: z.string().describe("Deep link to the exact console page or doc, or empty string"),
  evidence: EvidenceRefs,
});

const Phase = z.object({
  name: z.string().describe("e.g. 'Create the app', 'Configure OAuth', 'Test with your own account', 'Get approved for any user'"),
  duration: z.string().describe("Hands-on time and/or wait, e.g. '10 min', '2-6 weeks wait'"),
  gate: z.string().describe("What this phase unlocks, e.g. 'Works for you and up to 100 test users'"),
  steps: z.array(Step),
});

const Scope = z.object({
  scope: z.string(),
  purpose: z.string(),
  tier: z
    .enum(["basic", "sensitive", "restricted", "approval_required", "paid"])
    .describe("basic = self-serve; sensitive = needs provider review; restricted = review + security assessment; approval_required = partner program / application; paid = needs a paid plan"),
  note: z.string(),
});

const Gotcha = z.object({
  title: z.string(),
  detail: z.string(),
  severity: z.enum(["blocker", "warning", "info"]),
  evidence: EvidenceRefs,
});

const Blocker = z.object({
  symptom: z.string().describe("What the developer sees, e.g. an exact error message"),
  cause: z.string(),
  fix: z.string(),
});

const Evidence = z.object({
  id: z.string().describe("short id like e1, e2"),
  kind: z
    .enum(["tested", "docs", "community", "inferred"])
    .describe("tested = we ran a live check (probe) ourselves; docs = official provider documentation; community = forum/blog/third party; inferred = reasoning without a direct source"),
  title: z.string(),
  url: z.string(),
  finding: z.string().describe("What this source shows, in one or two sentences"),
  checked_at: z.string().describe("YYYY-MM-DD"),
});

const Artifact = z.object({
  name: z.string().describe("e.g. 'Slack app manifest', 'Values to paste into Composio'"),
  language: z.string().describe("yaml | json | text | bash"),
  content: z.string(),
});

export const GuideSchema = z.object({
  id: z.string().describe("kebab-case slug, e.g. 'gmail'"),
  app: z.string(),
  provider: z.string().describe("Company / platform that issues the OAuth app, e.g. 'Google Cloud'"),
  website: z.string(),
  category: z.string(),
  summary: z.string().describe("Two sentences a developer can read in 10 seconds: how hard, and the one thing that decides it"),
  verdict: z.object({
    difficulty: z.enum(["easy", "moderate", "hard", "very_hard"]),
    headline: z.string().describe("One line, e.g. 'Self-serve in 15 minutes; review only if you list on the marketplace'"),
    time_to_first_connection: z.string().describe("SHORT (lead with <8 words; optional detail after '; '). Time until the developer's own account can connect, e.g. '15-30 min'"),
    time_to_production: z.string().describe("SHORT (lead with <8 words; optional detail after '; '). Time until any user can connect, incl. approval wait, e.g. '4-8 weeks; 1-2 weeks if you avoid restricted scopes'"),
    hands_on_effort: z.string().describe("SHORT. Total active work, e.g. '1-2 hours'"),
    approval_wait: z.string().describe("SHORT (lead with <8 words; detail after '; '). e.g. 'None', '3-5 business days', 'Several weeks; depends on security assessment'"),
    cost: z.string().describe("SHORT (lead with <8 words; detail after '; '). e.g. 'Free', 'Free; lab fee for CASA assessment'"),
    decided_by: z.string().describe("The single factor that most changes the difficulty, e.g. 'Whether you need restricted Gmail scopes'"),
  }),
  own_app: z.object({
    managed_option: z.string().describe("Can the developer start on a platform-managed OAuth app (e.g. Composio managed auth) instead? Say what is known, or 'Unknown'"),
    when_you_need_your_own: z.string(),
  }),
  prerequisites: z.array(z.object({ item: z.string(), why: z.string() })),
  phases: z.array(Phase),
  scopes: z.array(Scope),
  review: z.object({
    required: z.string().describe("When review/approval is required and when it is not"),
    process: z.string(),
    typical_wait: z.string(),
    reviewers_check: z.array(z.string()),
  }),
  limits_before_approval: z.array(z.string()).describe("What works and what is capped while unapproved (user caps, test users, token expiry, rate limits)"),
  config: z.object({
    authorize_url: z.string(),
    token_url: z.string(),
    redirect_uri_rules: z.string(),
    pkce: z.string(),
    refresh_tokens: z.string(),
    dynamic_client_registration: z.string().describe("Whether the provider supports RFC 7591 DCR (an agent could register a client programmatically)"),
  }),
  gotchas: z.array(Gotcha),
  troubleshooting: z.array(Blocker),
  handoff: z.object({
    agent_can: z.array(z.string()),
    you_must: z.array(z.string()),
  }),
  artifacts: z.array(Artifact),
  evidence: z.array(Evidence),
  uncertainties: z.array(z.string()).describe("What is not verified, conflicting or likely to change"),
  confidence: z.enum(["high", "medium", "low"]),
  meta: z.object({
    generated_by: z.enum(["library", "live-agent"]),
    generated_at: z.string(),
    verification: z.string().describe("What was checked and how; empty for fresh agent output"),
  }),
});

// JSON Schema for the agent's submit_guide tool.
export const guideJsonSchema = (() => {
  const s = z.toJSONSchema(GuideSchema);
  delete s.$schema;
  return s;
})();
