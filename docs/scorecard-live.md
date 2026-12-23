# Calendly guide scorecard: live pipeline v1 vs v2 (checked 2026-12-22)

## Method

I took every distinct factual claim from `verdict`, `use_cases` (v2), `callback` (v2), `review`, `limits_before_approval`, `gotchas` and `scopes` in `docs/generated/calendly.json` (v1, gpt-oss-120b) and `docs/generated/calendly-v2.json` (v2, mostly gpt-oss-20b), merging duplicates. I did not score other sections (phases, config, troubleshooting, artifacts). Where those sections affect a finding, the note says so. I checked each claim on 2026-12-22 against Calendly's official docs (Creating an OAuth app, Authorization Scopes, Rate Limits, the OAuth token API reference, the Refresh Token Rotation guide and the FAQ) and Composio's Calendly toolkit page and authentication docs. I re-ran the two live probes with curl. Both `/.well-known` paths return 404, and `/oauth/authorize` returns 301 to calendly.com. I graded strictly. **correct** means an official source states it. **partly** means the core is right but a condition is missing or the claim is overstated. **wrong** means an official source contradicts it. **unsupported** means no source states it and none contradicts it. That includes "no app review", which fits Calendly's docs but is never stated in them. Time estimates are judgement calls, so they are unsupported. A **missed** item is a fact a developer needs that the guide leaves out of the scored sections. I counted one only when an official source supports it. For "flagged by pipeline", a wrong claim counts as flagged if its evidence was `inferred`/`unknown` or the claim appears in `uncertainties`.

Sources (short names used below):
- **CAL-APP**: https://developer.calendly.com/docs/authentication/creating-an-oauth-app
- **CAL-SCOPES**: https://developer.calendly.com/docs/authentication/scopes
- **CAL-RATE**: https://developer.calendly.com/api-docs/overview/rate-limits
- **CAL-TOKEN**: https://developer.calendly.com/api-docs/calendly-o-auth/o-auth/post-oauth-refresh-token ("Access Tokens expire after 2 hours", `expires_in` 7200)
- **CAL-ROT**: https://developer.calendly.com/docs/authentication/refresh-token-rotation-guide (refresh token revoked right after a successful use; deadline Aug 31, 2026)
- **CAL-FAQ**: https://developer.calendly.com/frequently-asked-questions (API usable on "any subscription plan, including the Free plan")
- **CMP-CAL**: https://docs.composio.dev/toolkits/calendly ("Composio-managed OAuth available? Yes"; redirect URI `https://backend.composio.dev/api/v1/auth-apps/add`, https, no trailing slash, exact match; end users cannot pick individual scopes)
- **CMP-AUTH**: https://docs.composio.dev/docs/authentication (Composio refreshes OAuth access tokens automatically before they expire)
- **PROBE**: my curl re-run of the pipeline's t1/t2 probes

## Totals

| guide | claims | correct | partly | wrong | unsupported | missed | wrong-but-flagged-by-pipeline |
|---|---|---|---|---|---|---|---|
| v1 (calendly.json, 120b) | 18 | 9 | 4 | 0 | 5 | 5 | 0 of 0 |
| v2 (calendly-v2.json, mostly 20b) | 22 | 12 | 3 | 4 | 3 | 5 | 2 of 4 (and 1 more half-flagged) |

## v1: calendly.json

| # | claim (JSON path) | verdict | source | note |
|---|---|---|---|---|
| 1 | `verdict.headline`, `approval_wait`: self-serve, no approval needed | unsupported | CAL-APP | The documented flow has no review step, but no page says "no review". |
| 2 | `verdict.time_to_first_connection` / `hands_on_effort`: 15-30 min, 1 hour | unsupported | - | Judgement call. |
| 3 | `verdict.time_to_production`: same as first connection, no extra wait | partly | CAL-APP | Calendly says to use a Sandbox app for development and "create a second app for Production". You cannot switch an app's environment. The unscored phase step "Switch app to production mode" is wrong for the same reason. |
| 4 | `verdict.cost`: Free | correct | CAL-FAQ | Any plan, including Free. |
| 5 | `verdict.decided_by`: depends on needing a custom redirect URI (Composio managed vs own app) | partly | CMP-CAL | The managed-vs-own choice is real. Framing it around the redirect URI is off: you bring your own app for branding, scopes or quota. |
| 6 | `review.required`, `gotchas[4]`: no external review or marketplace verification | unsupported | CAL-APP | Fits the docs, but nothing states it. v1 labelled this `docs` (e11) without support. |
| 7 | `review.required`: each user approves scopes during connection | correct | CAL-SCOPES | Scopes are "requested and approved" at install. |
| 8 | `review.process`: create app, set redirect URI, select scopes, save | correct | CAL-APP | Leaves out that the client secret and webhook signing key are shown only once. |
| 9 | `limits_before_approval[0]`: sandbox allows unlimited test users | unsupported | - | No Calendly page mentions test users. It also contradicts v1's own phase gate ("up to 100 test users"). e14 was labelled `docs` without support. |
| 10 | `limits_before_approval[1]`: production apps have no install caps | unsupported | - | Not documented. |
| 11 | `gotchas[0]`: exactly one redirect URI; http only on localhost in sandbox; https in production | correct | CAL-APP | "Enter exactly one URI". The environment table matches. |
| 12 | `gotchas[1]`: PKCE S256 mandatory; requests without a code challenge fail | correct | CAL-APP | Near-verbatim. |
| 13 | `gotchas[2]`: Composio redirect URI is `https://backend.composio.dev/api/v1/auth-apps/add` and must match exactly, "when using Composio's managed OAuth" | partly | CMP-CAL | The URI and the exact-match rule are right. The condition is wrong: the URI is for your own Calendly app. With managed OAuth you register nothing. |
| 14 | `gotchas[3]`: scopes are fixed per app, cannot be chosen per user, and are locked at creation | partly | CMP-CAL, CAL-SCOPES | Composio says users cannot pick individual scopes. Calendly's scopes page says "users can decline scopes during install". "Locked at creation" is overstated: you update the app or auth config and reconnect. |
| 15 | `gotchas[4]`: no paid plan required | correct | CAL-FAQ | |
| 16 | `gotchas[5]`: authorize endpoint redirects through calendly.com login | correct | PROBE | Re-probed: 301 to calendly.com/oauth/authorize. |
| 17 | `scopes[0]`: `scheduled_events:read` reads scheduled events | correct | CAL-SCOPES | |
| 18 | `scopes[1]`: `webhooks:write` creates and manages webhooks; write includes read | correct | CAL-SCOPES | Webhook delivery also needs the read scope for the event family you subscribe to. |

**v1 missed (sourced):**
1. Access tokens expire after 2 hours, and refresh tokens are single-use, rotating on every refresh (CAL-TOKEN, CAL-ROT). v1 only says expiry is unconfirmed (uncertainty e12, with a wrong 30-day guess that the code check caught).
2. API rate limits are 500 requests/user/min on paid plans and 50 on Free (CAL-RATE). v1's only rate-limit figure was a wrong "100 rps" that the code check caught.
3. Create Event Invitee caps: 5/day on Free and trials; 10/min, 50/hr and 100/day on paid non-Enterprise (CAL-RATE). These matter a lot for an AI booking agent.
4. Sandbox and Production are separate apps, so plan for two sets of credentials (CAL-APP).
5. Only 8 OAuth token requests per user per minute (CAL-RATE).

## v2: calendly-v2.json

| # | claim (JSON path) | verdict | source | note |
|---|---|---|---|---|
| 1 | `verdict.headline`, `review.*`, `use_cases[*].verdict.approval_wait`: no review needed | unsupported | CAL-APP | Same as v1 #1. Its evidence (e5) failed the source check and is listed in `uncertainties`. |
| 2 | `verdict` and `use_cases` time estimates: 15-30 min / 1-2 h, 10-20 min | unsupported | - | Judgement call. |
| 3 | `verdict.cost`, `use_cases[*].cost`: free, no fees | correct | CAL-FAQ | |
| 4 | `verdict.decided_by`: needs a developer account (the summary says "separate") | partly | CAL-APP | You log in with a normal Calendly account, Free works, and open Developer tools. No separate account exists. |
| 5 | `verdict.decided_by`, `scopes`: scopes are fixed, users cannot choose | partly | CMP-CAL, CAL-SCOPES | Composio says so (e10, quote found). Calendly says users can decline scopes. |
| 6 | `verdict.biggest_blocker`, `use_cases[0].verdict.biggest_blocker`, `use_cases[1].what_changes`: "No managed OAuth flow" | **wrong** | CMP-CAL | Composio-managed OAuth for Calendly is "Yes". `own_app.managed_option` says "Unknown" and uncertainty e9 asks the question, yet the verdict states it as fact. |
| 7 | `verdict.biggest_blocker`, all `use_cases`: you must register a custom app and handle token refresh | **wrong** | CMP-CAL, CMP-AUTH | You do not have to register an app (managed auth exists), and Composio refreshes OAuth tokens automatically. Both halves are false for a Composio user. Not flagged anywhere. |
| 8 | `use_cases[0].scopes`, `use_cases[2].scopes`, `scopes[1]` note, phase step "Select required scopes": `scheduled_events:read`, `availability:read`, `event_types:read`, `users:read` are "the minimum needed for reading events and creating links"; `availability:read` "required for scheduling links" | **wrong** | CAL-SCOPES | Creating a scheduling link needs `scheduling_links:write`. These read-only scopes cannot create links, and `availability:read` is not needed for links. With this config, the "create link" capability would fail. Flagged: e6 failed the source check and is in `uncertainties`. |
| 9 | `scopes[2]`, `scopes[3]`: `event_types:read` and `users:read` "required for link creation" | partly | CAL-SCOPES | Useful for finding your user and event type URIs before creating a link, but not enough on its own. |
| 10 | `use_cases[1].what_changes`: "Fewer scopes reduce rate limits" | **wrong** | CAL-RATE | Limits are per user per plan (500/min or 50/min) and do not depend on scopes. No evidence was cited and nothing flags it. |
| 11 | `callback.localhost`: http://localhost is allowed in sandbox only; production needs https | correct | CAL-APP | Its evidence e2 was wrongly downgraded: the text is on the page (see below). |
| 12 | `callback.hosted`: HTTPS, exact match, one redirect URI per app | correct | CAL-APP, CMP-CAL | |
| 13 | `callback.hosted`: "domain must be verified if required by Calendly" | unsupported | - | A hedge with no source. Calendly docs mention no domain verification. |
| 14 | `review.process`: users approve scopes during consent | correct | CAL-SCOPES | |
| 15 | `limits_before_approval[0]`, `config.refresh_tokens`: access tokens expire after 2 hours | correct | CAL-TOKEN | Sourced from a community page (e4), but the official docs confirm it. |
| 16 | `limits_before_approval[0]`: refresh tokens are single-use | correct | CAL-ROT | Enforced from Aug 31, 2026. With Composio this is handled for you (see #7). |
| 17 | `limits_before_approval[1]`: 500 req/min on paid plans, 50 on Free | correct | CAL-RATE | The limit is per user. |
| 18 | `limits_before_approval[2]`, `gotchas[3]`: Create Event Invitee capped at 10/min, 50/hr, 100/day on paid non-Enterprise | correct | CAL-RATE | Leaves out 5/day on Free and trials. See missed. |
| 19 | `gotchas[0]`: no OIDC metadata at /.well-known | correct | PROBE | Re-probed: 404 on both paths. Low value to a developer. |
| 20 | `gotchas[1]`: authorize endpoint redirects to sign-in first | correct | PROBE | |
| 21 | `gotchas[2]`: token endpoint requires `grant_type` | correct | CAL-TOKEN | |
| 22 | `scopes[0]`: `scheduled_events:read` lists events | correct | CAL-SCOPES | |

**v2 missed (sourced):**
1. The Composio redirect URI. If you bring your own Calendly app, register `https://backend.composio.dev/api/v1/auth-apps/add` (https, no trailing slash, exact match) (CMP-CAL). v2 instead tells the developer to register `https://yourapp.com/auth/callback`, and its artifact does the same. That would break the Composio connection. The pipeline had this fact as e9, but the code check discarded it wrongly.
2. `scheduling_links:write` is the scope that creates links (CAL-SCOPES). The guide never names it.
3. Create Event Invitee is 5/day on Free and trials (CAL-RATE). For an agent that books meetings, this is the most likely first blocker.
4. Sandbox and Production are separate apps (CAL-APP).
5. Only 8 OAuth token requests per user per minute (CAL-RATE).

## What the code checks caught vs. what slipped through

**Caught (v1):** Both downgrades were correct. e12, "tokens expire after 30 days", is wrong (it is 2 hours). e13, "100 rps" from a 404 page, is wrong (the limit is 500 or 50 per minute, and the real page is `/api-docs/overview/rate-limits`). Neither wrong number reached the scored sections. Both sat in `uncertainties`.

**Caught (v2):** The 5 quotes marked `found` (e4, e7, e8, e10, e12) all back claims that are correct against official docs. e6 was rightly flagged: the claim drawn from it, "these four scopes are the minimum", is wrong.

**False negatives (v2), the main problem.** At least 3 of the 6 "Failed source check" items were true and their quotes are on the cited pages:
- e3, "Every OAuth app must use Proof Key for Code Exchange (PKCE) with the `S256` method.", is verbatim on CAL-APP.
- e2, the sandbox/production redirect table, is on CAL-APP.
- e9, "must use `https`, have no trailing slash, and exactly match the `oauth_redirect_uri` field…", is on CMP-CAL.

e1 ("My Apps") and e6 are also close paraphrases of real page text. The cause is in `api/_lib/probes.js`: `squash()` does not strip Markdown. **Every failed quote except e5 contains backticks or `**`**, and the HTML-to-text page never does. Every quote that was found has neither. The cost was real. Losing e9 is what turned "Composio offers managed OAuth" into "No managed OAuth flow" (wrong #6) and dropped the Composio redirect URI (missed #1). The downgrades also pushed v2's `confidence` to "low" while its correct facts were thrown out.

**Slipped through (v2):** All 4 wrong claims ended up as plain fact in `verdict` or `use_cases`. #6 and #8 were flagged in `uncertainties`, but the writer still put them in the headline fields. #7 (you must handle token refresh) came from a correct community fact (e4) applied to the wrong context, and no check looks at Composio-specific consequences. #10 (fewer scopes reduce rate limits) had no evidence at all, and nothing requires `use_cases[].what_changes` to cite anything.

**Slipped through (v1):** v1 had no quote check. e10, e11 and e14 were labelled `docs` and cited CAL-APP for facts that page does not contain (free plan, no marketplace review, test users without caps). The phase step "switch app to production mode" also contradicts CAL-APP. None of these are counted as wrong in the scored sections, but they show that the `docs` label meant nothing in v1.

**Did the labels help?** Partly. In v2, 2 of the 4 wrong claims had an `inferred` or uncertainty trail, but the verdict gave a reader no sign of it. v1 made no wrong claims in the scored sections, and its 5 unsupported claims carried misleading `docs` labels. Overall, the bigger model with no quote check produced a more accurate guide than the smaller model with a buggy quote check.

## Suggestions for the pipeline

1. **Fix the quote matcher.** In `squash()`, strip Markdown (`` ` ``, `**`, `__`, `#`, `[text](url)` to `text`) and table pipes before comparing. Also add a fuzzy fallback, such as token overlap of at least 0.9 on a sliding window, and record the result as `found_fuzzy` instead of `not_found`. Re-run the v2 evidence: e2, e3 and e9 should pass.
2. **Never let a headline field contradict an open uncertainty.** If a claim's evidence is `inferred` or listed in `uncertainties`, `verdict.*` and `use_cases[].verdict.*` must say "unconfirmed" and must not assert the opposite. Concretely: block "No managed OAuth" while `own_app.managed_option` is "Unknown".
3. **Check the Composio side deterministically.** Fetch `docs.composio.dev/toolkits/<slug>` with code, not the model. Parse "Composio-managed OAuth available?" and the redirect URI, and inject them as fixed facts. Also add a rule that token refresh is handled by Composio, so "you must handle token refresh" is never a blocker for a Composio user.
4. **Map capabilities to scopes.** For each `use_cases[].capability` that contains a write verb (create, update, book), require at least one `:write` scope and fetch the provider's scope catalog to check it. That would have caught `create links` with read-only scopes and pointed to `scheduling_links:write`.
5. **Require evidence on every use-case claim and on limits.** `what_changes`, `biggest_blocker` and each `limits_before_approval` item should carry evidence ids, as `gotchas` do. Drop or mark any item without them, such as "fewer scopes reduce rate limits". Prefer an official page over a community copy when both exist: v2's rate-limit facts came from a third-party guide although CAL-RATE says the same.
