# OAuth Guide Navigator

**Live:** _add deployment URL_ · **How we know (method + verification):** [docs/method.md](docs/method.md)

A developer building an AI agent looks up an app (for example Gmail, Slack or a tool you've never heard of) and gets back:

- **A verdict.** Difficulty, and two clocks: the time until *their own* account connects, and the time until *any* user can connect, including the approval wait. Plus hands-on effort, cost, and **the one factor that decides it** (usually which scopes they need).
- **A path they can follow.** Phases that separate "works for you and your testers" from "works for everyone". Each step shows who does it (🤖 agent, 🤝 agent drafts / you submit, 👤 you), with a checkbox, a progress bar and a "next step" pointer saved in the browser.
- **Nuances and blockers.** Scope tiers, review requirements, limits before approval, and fixes for the errors people actually hit.
- **Artifacts an agent produced for them.** App manifests, scope justifications, review answers, demo-video scripts, and the values to paste into a Composio auth config.
- **Evidence on every claim.** Each step cites sources tagged **Tested** (we probed it live), **Docs**, **Community** or **Inferred**, plus a "what we couldn't verify" list.
- **Sharing.** Copy a link, copy or download it as Markdown, or print it. Live-generated guides are shared by putting the compressed guide in the URL, so no database is needed.

Apps outside the library go to a **live research agent**. It searches the provider's docs, reads the key pages, **probes the provider's OAuth endpoints live**, and writes a guide in the same format while the developer watches it work.

## Run it locally

```bash
npm install
cp .env.example .env.local      # add ANTHROPIC_API_KEY to enable live generation
npm start                       # http://localhost:3000
```

The library works without a key. Live generation needs `ANTHROPIC_API_KEY`. A run takes 1–4 minutes and costs roughly $0.30–1.00 in API usage (Claude Opus 5.5, medium effort, up to 8 searches and 6 page reads).

Other scripts:

| Command | What it does |
|---|---|
| `npm run probe` | Re-runs the live endpoint probes for library apps and writes `docs/probe-results.json` |
| `npm run check` | Validates every `guides/*.json` against the schema, checks that evidence references resolve, and rebuilds `guides/index.json` |
| `npm run generate -- "Calendly"` | Runs the live agent from the terminal and saves the guide to `docs/generated/` (add `--library` to save it to `guides/` for review) |

## Deploy (Vercel)

`npx vercel deploy --prod`, then set `ANTHROPIC_API_KEY` in the project's environment variables. Static files are served as-is. `api/generate.js` is a Node function with `maxDuration: 300` that streams NDJSON progress events.

## Layout

```
index.html, assets/        single-page UI (vanilla JS, no build step)
api/generate.js            POST {app} -> streamed progress events, then the guide
api/_lib/agent.js          the research agent (Claude + web search/fetch + live probes + submit_guide)
api/_lib/probes.js         live checks: OAuth/OIDC discovery (incl. dynamic client registration), authorize-endpoint probe, URL check
api/_lib/schema.js         the guide schema (zod): validates library files and agent output, and doubles as the agent's tool schema
guides/*.json              curated library
docs/method.md             approach, key decisions, verification results, limitations
docs/probe-results.json    raw output of the live probes cited as "Tested" evidence
scripts/                   probe, validate and generate CLIs
```

## Key decisions (short version; the full reasoning is in [docs/method.md](docs/method.md))

1. **Lead with two clocks, not a step list.** Almost every provider lets you connect your own account in minutes. The real question is how long until *any* user can, and that depends mostly on scopes.
2. **A small library spread across the difficulty range (9 apps) plus a live agent**, instead of 100 shallow entries. One schema covers both, so scaling up is a pipeline and review problem.
3. **Agents test what they can.** OIDC/OAuth discovery, dynamic client registration and authorize-endpoint probes are labelled "Tested". Everything else is labelled by source type, and what we couldn't verify is listed in the guide.
4. **Show the agent/human boundary per step.** That tells developers what to delegate and what to schedule time for.
5. **No database.** Library guides are static JSON. Live guides are shared by putting the compressed guide in the URL, and progress is saved in the browser.
6. **Claude Messages API with a manual tool loop**, hosted in a Vercel function. It streams progress, and the only setup is an API key. Server-side refusal fallbacks are turned on.

## Limitations

- No OAuth flow was completed and no provider review was submitted. Durations come from provider statements and community reports.
- An independent fact-check covered 4 of the 9 library guides (20 claims: 14 confirmed, 5 partly correct and fixed, 1 unverifiable).
- Live guides are unreviewed agent output and are labelled as such.
- Rate limiting is best-effort and per instance. Shared links for live guides are about 10 KB.
