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
- **Left out on purpose:** accounts, a database, a review queue and automated re-checking. The take-home asks for a working slice, and URL-encoded sharing removes the need for storage.

## How each guide is made

**Library guides.** Three research agents, three apps each, worked from official provider docs and Composio's toolkit docs. They had to cite a source for every step and every gotcha, label each source honestly (Tested, Docs, Community, Inferred), and put anything they couldn't confirm under "What we couldn't verify". A schema validator rejects dangling citations, and every library step cites at least one source. A **separate verification agent**, which didn't write the guides, then re-checked the highest-stakes claims in a sample (see below).

**Live guides.** There are two backends. Both write the same schema and run the same live probes.

*Free (Groq, the default).* The free tier allows about 8K tokens per minute, which is too little for a whole guide in one call, so [groq-agent.js](../api/_lib/groq-agent.js) is a staged pipeline:
1. One research call with Groq's built-in browser search returns 10–16 facts, each with its source URL, plus the provider's OAuth endpoints.
2. **A source check by code, not the model:** we download every cited page and confirm that each fact's numbers appear on it. Facts that fail, or whose page doesn't exist, are downgraded to "Inferred" and the writer is told not to state them as fact.
3. The live probes run.
4. Three small strict-JSON calls (overview, steps, nuances) cite one shared evidence list, paced to stay under the limit.

On Calendly the source check caught two bad facts: a token expiry ("30 days") that wasn't on the cited page, and a rate-limit claim citing a page that returns 404. Both ended up under "What we couldn't verify", not in the guide body. A weaker free model makes this kind of check essential.

*Claude (optional, deeper).* The agent ([api/_lib/agent.js](../api/_lib/agent.js)) runs on Claude with server-side web search and web fetch, plus three tools of our own that **actually exercise the provider**:

- `discover_oauth_metadata` reads `/.well-known/openid-configuration`, `oauth-authorization-server` and `oauth-protected-resource`, and reports endpoints, PKCE methods and **whether dynamic client registration is advertised**. If it is, an agent can register a client itself and the developer may not need an OAuth app at all.
- `probe_authorize_endpoint` calls the authorize URL with a fake `client_id` and records exactly how the provider responds.
- `check_url` confirms that console and doc pages are live and whether they sit behind a login.

The agent ends by calling `submit_guide`. The server checks the input against the schema and sends validation errors back for the agent to fix. The UI streams every search, page read and probe as it happens. Live guides are labelled "not reviewed by a person" and say how many searches, reads and probes went into them.

## What "Tested" means, and what it doesn't

"Tested" covers only the live probes above, run on 2026-12-22 (raw output in [probe-results.json](probe-results.json)). **We did not create provider accounts, register apps or complete an OAuth flow.** Agents can't sign into consoles, accept terms or verify a business, and the brief says paid accounts and approvals aren't expected. That boundary is also the product's "agent vs. you" split: the steps marked 👤 are exactly the ones our agents couldn't do.

What the probes found:

- **Notion's hosted MCP server supports dynamic client registration** (`mcp.notion.com/register`, PKCE S256). An MCP client can connect to Notion with no developer-portal setup. The REST API, which Composio's toolkit uses, still needs a public connection.
- **Salesforce advertises a registration endpoint**, but research showed it needs an admin-issued initial access token in the target org. It is not a way for an agent to onboard itself. A probe result needed research to interpret correctly.
- **Google, LinkedIn and Salesforce explicitly rejected the fake client.** Google packs its error into base64 (`invalid_client: The OAuth client was not found`), so the probe now decodes it. GitHub and Microsoft showed a sign-in page first, so the probe can't tell whether they check the client before login.
- **HubSpot's live metadata still advertises `/oauth/v1/token`**, while its quickstart uses `/oauth/v3/token`.

**A correction we made to our own tooling:** the first version of the probe matched the word "error" anywhere on the page, and reported that GitHub had "rejected the fake client". In fact GitHub had only shown its login page. A research agent caught the overclaim. The probe now needs an explicit OAuth error before it reports a rejection, and it labels "login page shown first" as inconclusive.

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

Each corrected guide records the fact-check in its "Verification" note. The other five library guides (Outlook, Notion, LinkedIn, Salesforce, Instagram) were checked only by the agents that wrote them.

## Limitations

- Provider policies change monthly; several findings above are from 2025-2026. Every guide shows when it was checked, and a production version would re-run the probes and re-check sources on a schedule.
- Live guides are unreviewed agent output. They are labelled as such, but a wrong claim can still get through, so the evidence chips are there to be clicked.
- We never completed an OAuth flow or a provider review. Time estimates come from provider statements and community reports, not our own submissions.
- Composio specifics (managed-app scopes, whether the managed Salesforce app needs installing per org) come from Composio's docs and weren't tested.
- Live guides are shared by putting the compressed guide in the URL (about 10 KB). That works in browsers, but some chat apps truncate long links; Markdown export is the fallback.
- Rate limiting is best-effort and per instance. A public deployment should add a real quota store.
- On Groq's free tier, a live guide uses about 35K of the 200K daily tokens, so about 5 live guides a day. The source check only verifies numbers; a fact without numbers that misreads its source can still get through.
