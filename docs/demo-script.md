# Demo video script (about 4 minutes)

Record at 1280×800, browser zoom 100%. Open https://oauth-guide-navigator.vercel.app in a fresh window. Clear the site's local storage first so the use-case answers are empty.

| Time | Screen | Say |
|---|---|---|
| 0:00 | Home page | "I built this for a developer shipping a hosted AI agent that connects other companies' accounts through Composio. Their question isn't 'how do I create an OAuth app'. It's 'when can my users connect, and what will stop me'." |
| 0:20 | Fill the 3 questions: *read and triage the inbox* · Other companies' users · Hosted URL | "Three questions decide the answer: what the agent does (that sets the scopes), who connects, and where the callback lives." |
| 0:35 | Open **Gmail** | "The verdict leads with two clocks: my first connection in about 30 minutes, and any user in 6 to 12 weeks, because reading mail is a restricted scope." |
| 0:55 | Click the **Send email only** chip, then **Compare all use cases** | "Same app, different product. Send-only drops to moderate, 1 to 3 weeks. Internal-only is same day. That's the decision a PM actually needs." |
| 1:15 | Next action box, then *Your path*: point at 🤖 / 🤝 / 👤 / ⏳ | "Every step says who does it: an agent, an agent drafts and I submit, only I can do it, or the provider decides and I wait." |
| 1:35 | Open *Requirements and nuances*, the review-time conflict gotcha | "Where Google's own pages disagree, 10 business days versus 3 to 5, the guide shows both instead of picking one." |
| 1:50 | Open *Evidence*, show a quote with **quote found** | "Every quote was checked by code against the live page. 73 of 73 library quotes are on their pages." |
| 2:05 | Open *Submission pack* | "The agent also drafts what I'd submit: scope justifications, a demo-video shot list and a support email." |
| 2:20 | Back home, type **Plausible Analytics**, Look up (or show a cached run) | "For an app outside the library, a live agent researches it while I watch: searches, quote check, and live probes of the OAuth endpoints." |
| 2:50 | Point at "Source check: X found, Y failed" | "Facts whose quote isn't on the cited page are downgraded to inferred by code, not by the model." |
| 3:05 | Blocker mode: paste a Google rejection email | "If I'm already stuck, I paste the rejection and get the likely cause, one next step and a reply draft." |
| 3:30 | Open *How we know* → registration table | "One real test: 'no OAuth app needed' MCP servers. Notion and Linear accepted my hosted callback. Vercel and Intercom accepted localhost but rejected production. That's the kind of trap this is for." |
| 3:50 | — | "What's not done: no provider review was actually submitted, and live guides on the free model are less accurate. The scorecard in the repo says how much less." |

## Likely interview questions, short answers

- **Why 9 apps, not 100?** They span the difficulty range and the hard cases (restricted scopes, marketplaces, tenant consent). Getting to 100 is a pipeline problem: the same generator, the quote check, and `recheck.mjs` flagging changed source pages for review.
- **How do you know a guide is right?** Quotes are checked by code, live probes are labelled Tested, and two independent scorecards (library and live) are in `docs/`.
- **What would you build next?** Scheduled re-checks with a review queue, a per-app "ask the provider" tracker, and taking automatic registration from probe to a full connection test.
- **Biggest risk?** Provider policy drift. Every guide shows its check date, and the re-check script exists for that reason.
