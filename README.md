# OAuth Guide Navigator

**Live:** https://oauth-guide-navigator.vercel.app · **Repo:** https://github.com/manogynaK/oauth-guide-navigator · **How we know:** [docs/method.md](docs/method.md) · **Scorecards:** [library](docs/scorecard-library.md), [live agent](docs/scorecard-live.md)

## Who it's for

A developer shipping a **hosted AI agent that connects other companies' users' accounts** through Composio. Connecting your own account takes minutes on almost every provider. What hurts is what comes after: scope reviews, marketplace listings, install caps, tenant admin consent, and callbacks that work on localhost but not in production. This tool answers three questions for one app and one use case: **when can any user connect, what will stop me, and what can an agent do for me?**

## What it does

- **Asks three questions first:** what the agent does (this sets the scopes), who connects (your own org or other companies), and where the callback is (localhost or hosted).
- **Verdict for that use case:** difficulty, *your* first connection vs. *any user* can connect, your active hours, the provider's wait, cost, and the biggest blocker. Use-case chips and a comparison table show how the answer changes. For example, Gmail send-only is moderate (1–3 weeks), while reading the inbox is very hard (6–12 weeks plus a yearly security assessment).
- **One next action, then the path.** Each step is marked 🤖 agent can do · 🤝 agent drafts, you submit · 👤 you must do · ⏳ provider decides.
- **Submission pack:** scope justifications, a demo-video shot list, a support email draft, and the values for your Composio auth config.
- **Evidence on every claim**, labelled Tested / Official / Community report / Inferred / Unknown with dates. Quotes are checked against the live page by code. Unknowns become **exact questions to ask the provider**.
- **Live research for any app** (free Groq models). You watch it search, check quotes and probe the provider's OAuth endpoints. It asks when a name is ambiguous and stops early if the app doesn't use OAuth.
- **Blocker mode:** paste a rejection email or OAuth error and get the likely cause, one next step and a reply draft.
- **Sharing:** a link (live guides are compressed into the URL, so there's no database), Markdown, or print.

Library: 9 apps across the difficulty range: GitHub, Notion, LinkedIn (easy) · HubSpot, Outlook, Slack (moderate) · Salesforce, Instagram (hard) · Gmail (very hard).

## Setup

```bash
npm install
cp .env.example .env.local      # add GROQ_API_KEY (free at console.groq.com) for live research and blocker mode
npm start                       # http://localhost:3000
```

The library works without a key. Optionally, `ANTHROPIC_API_KEY` (with `LLM_PROVIDER=anthropic`) switches live research to a deeper Claude agent.

**Deploy:** `npx vercel deploy --prod`, then set `GROQ_API_KEY` in the Vercel project. The static files are served as they are; `api/generate.js` (streams progress, up to 300s) and `api/blocker.js` are Node functions.

| Command | What it does |
|---|---|
| `npm run check` | Validates every guide against the schema and rebuilds `guides/index.json` |
| `node scripts/verify-quotes.mjs` | Downloads every cited page and checks each quote is on it |
| `node scripts/recheck.mjs` | Fingerprints every cited page; on later runs, flags pages that changed or lost a quote |
| `node scripts/dcr-test.mjs` | Tests whether MCP servers' automatic client registration accepts a hosted callback |
| `node scripts/catalog-scan.mjs [--register 30]` | Reads Composio's whole toolkit catalog, locates each `_MCP` server, checks its registration metadata, and optionally registers a test client on a sample |
| `npm run probe` | Re-runs the live OAuth endpoint probes for library apps |
| `npm run generate -- "Calendly"` | Runs the live pipeline from the terminal |

## How the live agent works

One agent and deterministic checks ([groq-agent.js](api/_lib/groq-agent.js)):

1. **Resolve** the name, and ask if it's ambiguous.
2. **Research** with browser search, for your use case. Every fact needs a source URL and an exact quote.
3. **Check** by code: the quote must be on the cited page, or the fact is downgraded to Inferred. App-hosting sites that may be AI-generated guides are dropped.
4. **Probe**: OAuth/OIDC/MCP discovery, the authorize endpoint with a fake client, the console page, and Composio's toolkit page (managed auth? redirect URI?).
5. **Write** in four small strict-JSON parts, composing the verdict only from checked claims.

Protections on the live link: per-IP rate limits, a cache by app and use case (server 24h, browser 7 days), https-only fetching with private addresses blocked, and page text treated as data.

## Verification

- **Quote check (library):** 73 of 73 quotes found on their cited pages ([quote-check.json](docs/quote-check.json)).
- **Library scorecard:** an independent checker took the 6 highest-stakes claims from each of Gmail, Slack, HubSpot, Outlook and Salesforce. **30 claims: 25 correct, 5 partly right, 0 wrong, 0 unsupported, plus 5 missed facts** (4 of them runtime rate limits). The partly-right claims were overstatements ("only"), costs resting on vendor sources, and a wait we called "undocumented" that Microsoft does document. All 10 items are now fixed in the guides ([scorecard-library.md](docs/scorecard-library.md)).
- **Live agent scorecard:** two Calendly runs, every claim hand-checked. The 120b run had 0 wrong claims in 18 (9 correct, 4 partly, 5 unsupported). The run that fell back to the small 20b model had 4 wrong claims in 22. That check also showed our quote matcher was rejecting true facts written in Markdown; that is fixed, and Composio facts are now read by code ([scorecard-live.md](docs/scorecard-live.md)).
- **Tested by us:** live OAuth probes for every library app ([probe-results.json](docs/probe-results.json)), plus real automatic-registration tests with our hosted callback. **Notion, Linear, Atlassian and Sentry MCP accepted it. Vercel and Intercom MCP rejected it but accepted localhost**, so "no app needed" breaks exactly when you ship ([dcr-results.json](docs/dcr-results.json)).

- **The brief's 930 / 685 hypothesis, tested on Composio's live catalog** ([catalog-findings.md](docs/catalog-findings.md)): the numbers match exactly. Of 2,580 toolkits, 930 are bring-your-own and 685 of those are `_MCP`. 678 of the 685 are listed as automatic registration. Of their servers, 458 were located, and all of them advertise automatic registration. But in a registration test across 35 servers, **3 rejected a hosted callback and accepted only localhost** (Vercel, Intercom, Typeform). So guide effort belongs on the 245 classic OAuth apps, and the risk for MCP entries is the callback allowlist.

## Key decisions

1. **Use case before app.** The same app can be a same-day job or a three-month one depending on scopes and audience, so the verdict follows the developer's answers.
2. **Two clocks and one next action** instead of a long step list.
3. **Depth over breadth:** 9 well-checked guides plus a live agent, not 100 shallow ones. One schema covers both.
4. **Checks by code, not by the model:** quote matching, Composio facts and endpoint probes. The free model is weaker, so the code checks carry more of the weight.
5. **Be clear about unknowns:** conflicts are shown side by side (Google: 10 vs. 3–5 business days), and unknowns become provider questions.

## Left out

Accounts, a database, a polished landing page, numeric scores, and 100 shallow guides. **No provider review was submitted and no full OAuth flow was completed;** durations come from provider statements and community reports.

## Getting to 100 apps

1. Generate drafts with the live pipeline, 10–20 a day on the free tier or more on paid models.
2. Run `verify-quotes` and a human review of the verdict on each draft, then commit it to `guides/`.
3. Run `recheck.mjs` daily (cron or GitHub Actions). It flags only the guides whose source pages changed or lost a quote, so review effort scales with policy changes, not with the number of apps.
4. Run `dcr-test.mjs` over every MCP server in the list to sort out where "no app needed" holds for hosted agents.

## Limitations

- Live guides are unreviewed agent output. On the free tier, quality drops when the large model's daily quota runs out (the guide says so).
- Rate limits and the cache are per server instance (best-effort).
- Shared links for live guides are about 10 KB; some chat apps truncate long links, so Markdown export is the fallback.
- Provider policies change monthly; every guide shows the date it was checked.
