# How we know: approach, decisions, verification

## The problem, as I understood it

Three things get confused:

- **The provider OAuth app** is registered once by the developer, with Google, Slack and so on. It holds the client ID and secret, the redirect URI, the scopes it may request, and the provider's approval status.
- **The developer's integration** is their auth config in Composio. It points at either Composio's managed OAuth app or the developer's own.
- **A user's connection** is the per-user token minted through that OAuth app when an end user clicks "Connect Gmail".

Composio's managed apps let a developer start without any of this. They need their own OAuth app when they want their own name on the consent screen, their own quotas, scopes the managed app doesn't have, or control over the provider relationship before launch. Getting that app approved is the slow, unpredictable part.

The insight that shaped the product: **there are two clocks.** The time until the developer's *own* account connects is minutes for almost every provider. The time until *any* user can connect ranges from "same day" (GitHub, Notion) to "6-12 weeks plus a paid security assessment" (Gmail read scopes). What sets the second clock is almost always **which scopes you ask for**, plus a few non-obvious caps: Slack's history rate limit for non-Marketplace apps, HubSpot's 25-install limit, and Salesforce External Client Apps working only in their own org. A guide that hides this inside a step list fails the developer. So every guide leads with both clocks and "what decides it".

## Scope I chose

- **Nine library guides spread across the difficulty range**, not a shallow list of 100. Easy: GitHub, Notion, LinkedIn member scopes. Moderate: Slack, HubSpot, Microsoft Outlook. Hard: Salesforce, Instagram. Very hard: Gmail. Each one shows a different kind of blocker: scope tiers, marketplace caps, tenant consent policy, org installs, business verification, and a paid security assessment.
- **A live agent for anything else**, writing the same guide format so library and live guides read the same way.
- **One schema for everything** ([api/_lib/schema.js](../api/_lib/schema.js)). It validates library files, serves as the agent's output tool, and drives the UI. Getting to 100 is then a pipeline problem (run the agent, have a person review, run `npm run check`), not a design problem.
- **Left out on purpose:** accounts, a database and a review queue. The take-home asks for a working slice, and URL-encoded sharing removes the need for storage. Re-checking exists as a script ([recheck.mjs](../scripts/recheck.mjs)) but isn't scheduled yet.

## How each guide is made

**Library guides.** Three research agents, three apps each, worked from official provider docs and Composio's toolkit docs. They had to cite a source for every step and every gotcha, label each source honestly (Tested, Docs, Community, Inferred), and put anything they couldn't confirm under "What we couldn't verify". A schema validator rejects dangling citations, and every library step cites at least one source. A **separate verification agent**, which didn't write the guides, then re-checked the highest-stakes claims in a sample (see below).

**Live guides.** There are two backends. Both write the same schema and run the same live probes.

*Free (Groq, the default).* The free tier allows about 8K tokens per minute per model, which is too little for a whole guide in one call, so [groq-agent.js](../api/_lib/groq-agent.js) is a staged pipeline. One agent does the research; code does the checking.
0. **Resolve the name.** A small model decides whether the name is ambiguous ("Mercury": the bank or something else?). If it is, the UI asks the developer to pick one instead of guessing.
1. **Research for the developer's use case.** The research call gets the three answers from the home page (what the agent does, who connects, where the callback is) and returns 10–16 facts. Each fact has its source URL and **an exact sentence copied from that page**. If the app turns out not to use OAuth (API keys only), the pipeline stops and says so, which saves the writing tokens.
2. **Source check by code, not the model.** We download every cited page and look for the quoted sentence. Comparison ignores case, quote styles, dashes and the spaces left by stripped HTML tags. Facts whose quote isn't on the page, or whose page doesn't exist, are downgraded to "Inferred" and the writer is told not to state them as fact. Facts citing app-hosting sites (`*.vercel.app` and similar) are dropped, because AI-generated guides quoting each other is how errors spread.
3. **Live probes** (below).
4. **Four small strict-JSON calls:** verdict, nuances plus submission pack, steps, and use-case variants. They alternate between `gpt-oss-120b` and `gpt-oss-20b` so each stays under its own per-minute budget. If the big model's daily quota runs out, the rest of the run moves to the small one, and the guide says so.

On Plausible the pipeline found a nuance I had wrong: its REST API uses API keys, but its MCP server uses OAuth 2.1 with PKCE (quotes found on plausible.io/docs/mcp; our probe found the live metadata). The same run cited two "facts" from another AI-generated OAuth guide site, and that is why such hosts are now dropped by code.

On Calendly the first version of the source check caught two bad facts: a token expiry ("30 days") that wasn't on the cited page, and a rate-limit claim citing a page that returns 404. Both ended up under "What we couldn't verify", not in the guide body. A weaker free model makes this kind of check essential.

*Claude (optional, deeper).* The agent ([api/_lib/agent.js](../api/_lib/agent.js)) runs on Claude with server-side web search and web fetch, plus three tools of our own that **actually exercise the provider**:

- `discover_oauth_metadata` reads `/.well-known/openid-configuration`, `oauth-authorization-server` and `oauth-protected-resource`, and reports endpoints, PKCE methods and **whether dynamic client registration is advertised**. If it is, an agent can register a client itself and the developer may not need an OAuth app at all.
- `probe_authorize_endpoint` calls the authorize URL with a fake `client_id` and records exactly how the provider responds.
- `check_url` confirms that console and doc pages are live and whether they sit behind a login.

The agent ends by calling `submit_guide`. The server checks the input against the schema and sends validation errors back for the agent to fix. The UI streams every search, page read and probe as it happens. Live guides are labelled "not reviewed by a person" and say how many searches, reads and probes went into them.

## What "Tested" means, and what it doesn't

"Tested" covers the live probes above, run on 2026-12-22 (raw output in [probe-results.json](probe-results.json)), and the registration test below. **We did not create provider accounts, register apps in a developer console or complete an OAuth flow.** Agents can't sign into consoles, accept terms or verify a business, and the brief says paid accounts and approvals aren't expected. That boundary is also the product's "agent vs. you" split: the steps marked 👤 are exactly the ones our agents couldn't do.

What the probes found:

- **Notion's hosted MCP server supports dynamic client registration** (`mcp.notion.com/register`, PKCE S256). An MCP client can connect to Notion with no developer-portal setup. The REST API, which Composio's toolkit uses, still needs a public connection.
- **Salesforce advertises a registration endpoint**, but research showed it needs an admin-issued initial access token in the target org. It is not a way for an agent to onboard itself. A probe result needed research to interpret correctly.
- **Google, LinkedIn and Salesforce explicitly rejected the fake client.** Google packs its error into base64 (`invalid_client: The OAuth client was not found`), so the probe now decodes it. GitHub and Microsoft showed a sign-in page first, so the probe can't tell whether they check the client before login.
- **HubSpot's live metadata still advertises `/oauth/v1/token`**, while its quickstart uses `/oauth/v3/token`.

**A correction we made to our own tooling:** the first version of the probe matched the word "error" anywhere on the page, and reported that GitHub had "rejected the fake client". In fact GitHub had only shown its login page. A research agent caught the overclaim. The probe now needs an explicit OAuth error before it reports a rejection, and it labels "login page shown first" as inconclusive.

### Automatic registration with a hosted callback (MCP servers)

"No OAuth app needed" holds only if the server's automatic client registration (RFC 7591) accepts **your production callback**. [dcr-test.mjs](../scripts/dcr-test.mjs) found each MCP server's registration endpoint and registered one public client whose only redirect URI was this project's hosted URL (`https://oauth-guide-navigator.vercel.app/callback`). These are real, unused client records named as a test; no user data or tokens are involved. Raw results: [dcr-results.json](dcr-results.json).

| MCP server | Hosted callback | localhost callback |
|---|---|---|
| Notion | ✅ accepted (201) | not needed |
| Linear | ✅ accepted (201) | not needed |
| Atlassian | ✅ accepted (201) | not needed |
| Sentry | ✅ accepted (201) | not needed |
| **Vercel** | ❌ `invalid_redirect_uri`: "not approved for use by this authorization server" | ✅ accepted |
| **Intercom** | ❌ "not in the allowlist, reach out to Intercom Customer Support" | ✅ accepted |
| Asana | no OAuth metadata at the paths checked | n/a |

**Scaled up on 2026-12-27** across Composio's whole catalog: the brief's 930 BYO / 685 `_MCP` numbers match exactly, 458 MCP servers were located (all advertise registration), and a 30-server sample found one more hosted-callback rejection (Typeform). Details: [catalog-findings.md](catalog-findings.md).

So for Vercel and Intercom, an MCP client works on a laptop but a hosted agent is blocked until the provider allowlists its callback. That is easy to miss if you test only on localhost.

## What we learned (things older guides get wrong)

- **Gmail:** `gmail.metadata` and `gmail.compose` are *restricted*, not sensitive. Only `gmail.send` and `gmail.labels` avoid restricted-scope review and the yearly CASA assessment. Apps in Testing mode cap at 100 test users, and their refresh tokens expire after 7 days. CASA tiers were renamed AL1/AL2 in June 2026.
- **Slack:** since 2025-05-29, non-Marketplace distributed apps get `conversations.history` and `conversations.replies` at 1 request per minute and 15 messages per call. That cripples agents that read channels. Getting onto the Marketplace takes 10+ active workspaces and a review that can run up to 10 weeks. Slack's own pages disagree on whether older installs are affected; we list that as unresolved.
- **HubSpot:** new apps must be built as CLI projects (legacy public apps can't be created since 2026-06-23). Marketplace-distributed apps are capped at 25 installs until the listing is approved.
- **Salesforce:** creating new Connected Apps is disabled by default since Spring '26. External Client Apps are *local* by default, so serving customer orgs means a managed package. Refresh tokens now rotate and expire after 30 idle days.
- **Instagram:** newly created Meta apps can't set up "Instagram API with Instagram Login" and get Unified Login instead. That may clash with toolkits built for Instagram Login (flagged, not confirmed).
- **Microsoft:** Microsoft doesn't review the app itself. The real gate is each customer tenant's consent policy, which often requires a *verified publisher*. Register in the right tenant from day one, because an app can't be moved between tenants.
- **GitHub:** "Expire user access tokens" is now on by default, and from 2027-01-05 new apps get expiring tokens only. Callback matching is exact, and new organizations block unapproved OAuth apps from private data.
- **Composio itself:** toolkit pages list the callback `https://backend.composio.dev/api/v1/auth-apps/add`, while the newer custom-auth docs use `https://backend.composio.dev/api/v3/toolkits/auth/callback` (v1 still supported). Every guide says to register exactly what the auth-config form shows.

## Verification of a sample

A separate agent, which didn't write the guides and wasn't shown their reasoning, took the 5 highest-stakes claims from each of Gmail, Slack, HubSpot and GitHub. These were claims that change difficulty, time, cost, or whether something blocks the developer. It checked each one against the cited source and an independent search for the current primary source. It also checked one "Tested" claim per guide against the raw probe output.

- **20 claims: 14 confirmed, 5 partly correct, 0 wrong, 1 unverifiable.** Every date checked matched its source (2025-05-29, 2025-09-22, 2026-06-23, 2027-01-05).
- **All 4 probe descriptions were accurate** and correctly hedged.
- **Most consequential correction (Slack):** the guide implied installs from before May 2025 keep the higher history rate limit. Slack's method reference does say that, but Slack's own changelog moved existing unlisted installs to 1 request/min on 2026-03-03. The reference page is stale. We corrected the guide to plan for the low limit on every non-Marketplace install.
- **Other corrections:**
  - GitHub's 5,000/hour limit rises to 15,000 for Enterprise Cloud org members.
  - HubSpot token lifetime should be read from `expires_in`, not hard-coded as 30 minutes.
  - Slack's Marketplace requires AI agent features to still work on free-plan workspaces.
  - Gmail add-on scopes are also non-restricted (an edge case).
- **Could not verify:** CASA assessment lab prices. Google publishes none, and the only figures come from a vendor blog. The guide labels them as such.

What the errors had in common: **missing conditions rather than wrong facts**, **absolute wording** ("regardless", "does not scale") that went further than the sources, and **conflicting provider docs** that were flagged in the evidence but not carried through to the headline limits. That last one is a prompt-level lesson. The live agent is now told to carry conflicts into `uncertainties` and lower its confidence.

**Second pass (all 9 guides).** Three more agents re-checked every guide while adding use-case variants, callback rules and provider questions, and copied the exact supporting sentence into the evidence. They found and fixed:
- **Outlook (major):** Microsoft's own consent policy, the default for new tenants, blocks users from consenting to Mail.Read and Calendars.* themselves. The guide had said Mail.Read needed no admin consent.
- **HubSpot:** legacy private apps can no longer be created (since 2026-10-26).
- **Slack:** Composio runs two managed Slack apps (Standard and Legacy) with different triggers.
- **Salesforce:** Salesforce's own estimate for a security review attempt is about 4–6 weeks; two tool claims we couldn't source were removed.
- **Gmail:** the Google FAQ (10 business days for sensitive scopes) and a 2019 developer post (3–5 days) disagree. Both are shown, side by side.

**Quote check by code (library).** [verify-quotes.mjs](../scripts/verify-quotes.mjs) downloads every cited page and checks each quote. **73 of 73 quotes were found** (results in [quote-check.json](quote-check.json)). Getting there exposed two bugs in our own checker, which also affected live guides. Google served pages in another language because we sent no `Accept-Language` header. And our 300 KB download cap cut Google help pages off before the article text began. Both are fixed.

**Scorecards (third pass, independent).**
- **Library** ([scorecard-library.md](scorecard-library.md)): 30 high-stakes claims across Gmail, Slack, HubSpot, Outlook and Salesforce. 25 correct, 5 partly right, 0 wrong, 0 unsupported, plus 5 missed facts. Four of the misses were runtime rate limits, which we had under-covered. All 10 items are fixed in the guides.
- **Live agent** ([scorecard-live.md](scorecard-live.md)): two Calendly runs. The 120b run had 0 wrong claims in 18. The run that fell back to the 20b model had 4 wrong in 22, and two of the four were flagged by the pipeline but still put into the verdict. The checker traced the main cause to our quote matcher: it rejected true quotes written with Markdown backticks, so it threw out Composio's "managed OAuth: Yes". Fixes: Markdown-aware matching with a strict fuzzy fallback (tested against altered quotes), Composio toolkit facts read by code, and writer rules that keep unknowns out of the verdict and require write scopes for write actions.

Each corrected guide records the fact-check in its "Verification" note. The other five library guides (Outlook, Notion, LinkedIn, Salesforce, Instagram) were checked only by the agents that wrote them.

## Edge cases tested (live pipeline)

| Input | Result |
|---|---|
| Misspelled: "Calendy" | ✅ Resolved to Calendly and produced a full guide |
| Ambiguous: "Mercury" | ✅ Asked: Mercury (banking API) or another Mercury |
| Common name: "Zoom" | ✅ No question asked (an early version wrongly asked "Zoom or ZoomInfo?"; fixed) |
| Same name, one obvious meaning: "Drift" | Treated as Salesloft's Drift without asking. That's reasonable, but it shows the name check only asks when two products are comparably known |
| Website URL: "https://www.typeform.com/" | ✅ Resolved, researched, quotes checked, probed. The writing step then hit the free daily quota |
| OAuth only through MCP: "Plausible Analytics" | ✅ Found that its REST API uses API keys while its MCP server uses OAuth 2.1 (quotes found, metadata probed); Composio's toolkit uses an API key |
| API-key-only and no-OAuth apps (Postmark, Hacker News), tiny app (SavvyCal) | Not run: both free models' daily quotas were used up. The early-stop path ("this app doesn't use OAuth") is built but hasn't been seen on a real run |

## Limitations

- Provider policies change monthly; several findings above are from 2025-2026. Every guide shows when it was checked, and a production version would re-run the probes and re-check sources on a schedule.
- Live guides are unreviewed agent output. They are labelled as such, but a wrong claim can still get through, so the evidence chips are there to be clicked.
- We never completed an OAuth flow or a provider review. Time estimates come from provider statements and community reports, not our own submissions.
- Composio specifics (managed-app scopes, whether the managed Salesforce app needs installing per org) come from Composio's docs and weren't tested.
- Live guides are shared by putting the compressed guide in the URL (about 10 KB). That works in browsers, but some chat apps truncate long links; Markdown export is the fallback.
- Rate limiting is best-effort and per instance. A public deployment should add a real quota store.
- On Groq's free tier a live guide uses about 35–70K tokens, against 200K a day per model, so a handful of live guides a day. Repeat requests come from a cache (server: 24 hours; browser: 7 days).
- The quote check proves a sentence is on the page, not that the claim reads it correctly. A true quote attached to an overstated claim can still get through; the scorecard measures how often.
- Blocker mode is one model call with the library guide as context. It has no web access, so for apps outside the library it can only reason from the pasted text, and it says so in its caveat.
