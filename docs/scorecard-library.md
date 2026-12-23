# Library scorecard: 5 guides, 30 claims

## Method

An independent check, done 2026-12-22, of five guides: gmail, slack, hubspot, microsoft-outlook and salesforce. From each guide we took the 6 claims with the most at stake that could be checked, 30 in all. They came from `verdict`, `use_cases[].verdict`, `review`, `limits_before_approval` and `gotchas`. We preferred claims with numbers, dates or conditions: review times, caps, token lifetimes, costs and deprecation dates.

We fetched each claim's source the same day. We started with the guide's own evidence URL, then looked for the provider's primary page by searching independently. Several Salesforce developer pages (developer.salesforce.com, admin.salesforce.com) returned HTTP 403 to our fetcher. For those claims we used Trailhead and the Salesforce blog, which we read in full, plus Salesforce page text as it appears in search results; the notes say where that applies.

Verdicts:
- **correct**: the source supports the claim, including its conditions.
- **partly**: the core is right, but a condition is missing, a number is off, or the claim overstates.
- **wrong**: the source contradicts the claim.
- **unsupported**: we found no source that says it, and nothing that contradicts it.

"Missed" lists important facts a developer needs that the guide never mentions. We list one only when it has a primary-source citation. We did not edit any guide.

## Totals

| Guide | Correct | Partly | Wrong | Unsupported | Missed |
|---|---|---|---|---|---|
| gmail | 4 | 2 | 0 | 0 | 1 |
| slack | 6 | 0 | 0 | 0 | 1 |
| hubspot | 6 | 0 | 0 | 0 | 1 |
| microsoft-outlook | 5 | 1 | 0 | 0 | 1 |
| salesforce | 4 | 2 | 0 | 0 | 1 |
| **Total** | **25** | **5** | **0** | **0** | **5** |

## gmail

| # | Claim | Verdict | Source | Note |
|---|---|---|---|---|
| 1 | `verdict.approval_wait`: brand 2-3 business days; sensitive 10 business days (FAQ); restricted "about 6 weeks per Google's FAQ"; not guaranteed | correct | https://support.google.com/cloud/answer/13463817 | The FAQ table gives 2-3 business days, 10 business days and 6 weeks, and says "not guaranteed". |
| 2 | `verdict.cost`: Google charges nothing; lab prices "$675 (AL1) to $5,400-$9,000 (AL2) per year" | partly | https://www.stingrai.io/blog/google-casa-assessment-2026 (vendor) | Eydle's AL2 starts at $3,000, so "$5,400-$9,000" is too high at the low end. TAC's prices are one-time with revalidation cycles, not "per year". Google's pages give no fees at all. |
| 3 | `limits_before_approval[1]`: in Testing, refresh tokens expire after 7 days unless the scopes are only openid/email/profile | correct | https://developers.google.com/identity/protocols/oauth2 | Matches the source, including the exception for the "subset of name, email address, and user profile". |
| 4 | `limits_before_approval[3]`: at most 100 refresh tokens per Google Account per client; the oldest is invalidated silently | correct | https://developers.google.com/identity/protocols/oauth2 | Matches the source word for word. |
| 5 | `gotchas[0]`: "Only gmail.send (sensitive) and gmail.labels (non-sensitive) avoid restricted-scope verification" | partly | https://developers.google.com/workspace/gmail/api/auth/scopes | Overstates. Four `gmail.addons.current.*` scopes are also non-sensitive or sensitive (action.compose, message.action, message.metadata, message.readonly). That metadata and compose are restricted is correct. |
| 6 | `use_cases[internal-workspace].verdict`: internal app ships the same day, no Google verification, no CASA | correct | https://support.google.com/cloud/answer/13464323 | Internal-use apps skip verification and the 100-user cap. The guide's caveat that an admin may need to approve is also correct. |

**Missed**
- Gmail API per-user quota is 6,000 quota units per minute per user per project, and `messages.send` costs 100 units. That caps sending at about 60 messages a minute per user. The guide never mentions API quota. Source: https://developers.google.com/workspace/gmail/api/reference/quota

## slack

| # | Claim | Verdict | Source | Note |
|---|---|---|---|---|
| 1 | `limits_before_approval[0]`: unlisted apps get Tier 1 (1 request/min) and a limit of 15 on conversations.history/replies; new apps and installs since May 29, 2025; existing installs since March 3, 2026 | correct | https://api.slack.com/changelog/2026-rate-limits ; https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps | The March 3, 2026 date is in the changelog. The method reference is still stale, and the guide's gotcha flags that. |
| 2 | `verdict.approval_wait`: Marketplace preliminary review up to 10 business days, functional review up to 10 weeks | correct | https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide | Matches. Updates take 6 weeks, and Slack cannot expedite; both are also in the guide. |
| 3 | `gotchas[2]`: the app must be active in 10 or more workspaces before submitting | correct | https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide | "Installed on 10 or more active workspaces". Active means used in the past 28 days. |
| 4 | `verdict.cost` and `gotchas[6]`: AI agent/assistant UI needs a paid Slack plan, but the app must still work on free plans | correct | https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements/ | Matches both parts. |
| 5 | `limits_before_approval[1]`: internal and Marketplace apps keep Tier 3 and a limit of up to 999 | correct | https://docs.slack.dev/reference/methods/conversations.history | The reference says "maximum limit of 999". The changelog says 1,000 for internal apps, a trivial difference. |
| 6 | `gotchas[4]`: token rotation can't be turned off; PKCE makes the app a public client and can only be undone through Slack support | correct | https://docs.slack.dev/authentication/using-token-rotation/ ; https://docs.slack.dev/changelog/2026/03/30/pkce | Both quotes match. |

**Missed**
- Slack's API Terms of Service (effective 10 Oct 2025) bind every app used outside your own organization, not only Marketplace apps. They ban using API data to train an LLM and ban bulk export of message and file data. Apps that use the Data Access API or Real-Time Search API also may not create "persistent copies, archives, indexes or long-term data stores". This limits agent design for search and memory. The guide raises LLM training only as a Marketplace reviewer check. Source: https://slack.com/terms-of-service/api

## hubspot

| # | Claim | Verdict | Source | Note |
|---|---|---|---|---|
| 1 | `verdict` and `limits_before_approval[0]`: marketplace-distribution apps are capped at 25 installs until listed, enforced since Sept 22, 2025; test accounts don't count | correct | https://developers.hubspot.com/changelog/new-marketplace-distribution-app-install-limits ; https://developers.hubspot.com/docs/apps/developer-platform/build-apps/manage-apps-in-hubspot | The date, the cap and the test-account exclusion all match. |
| 2 | `limits_before_approval[1]`: private distribution allows 10 allowlisted accounts, or 100 for Solution Partners | correct | https://developers.hubspot.com/changelog/new-marketplace-distribution-app-install-limits | The 100 applies only to OAuth apps created in a Solution Partner portal; the guide's "per the changelog" is accurate. |
| 3 | `review.process`: 3 active, unaffiliated installs in the past 30 days; OAuth must be the only auth method | correct | https://developers.hubspot.com/docs/apps/developer-platform/list-apps/listing-your-app/app-marketplace-listing-requirements | Matches. |
| 4 | `verdict.approval_wait`: initial review within 10 business days; full process up to 60 days from when feedback is shared | correct | https://developers.hubspot.com/docs/apps/developer-platform/list-apps/listing-your-app/app-marketplace-listing-requirements | Matches. |
| 5 | `gotchas[1]`: legacy public apps can't be created as of June 23, 2026 | correct | https://developers.hubspot.com/docs/apps/legacy-apps/public-apps/overview | Matches. |
| 6 | `gotchas[6]`: legacy private apps can't be created since Oct 26, 2026; existing ones keep working | correct | https://developers.hubspot.com/docs/apps/legacy-apps/private-apps/overview | Matches. |

**Missed**
- Rate limit for marketplace-distributed OAuth apps: each installing HubSpot account gets 110 requests per 10 seconds. The API limit increase add-on does not raise it, and the CRM Search API has its own, stricter limits. The guide doesn't give this throughput ceiling. Source: https://developers.hubspot.com/docs/developer-tooling/platform/usage-guidelines

## microsoft-outlook

| # | Claim | Verdict | Source | Note |
|---|---|---|---|---|
| 1 | `limits_before_approval[2]`: the Microsoft-managed default policy for new tenants blocks user consent to Mail.Read/ReadWrite, Calendars.\*, MailboxSettings.\*, Contacts.ReadWrite and Chat.\*; Mail.Send and User.Read stay user-consentable | correct | https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/manage-app-consent-policies | Matches the page (updated 2026-12-07). The real list is longer (Tasks.\*, People.Read, OnlineMeetings.\*), but nothing stated is wrong. |
| 2 | `verdict.cost`: publisher verification is free and needs no license | correct | https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview | "Microsoft doesn't charge developers... No license is required." |
| 3 | `review.required` and `gotchas[1]`: with risk-based step-up consent, users can't consent to unverified multi-tenant apps registered after Nov 8, 2020 that request more than basic profile access | correct | https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview | The conditions match: multi-tenant, beyond sign-in and profile, cross-tenant. |
| 4 | `limits_before_approval[4]` and `gotchas[5]`: client secrets expire after at most 24 months | correct | https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials | Matches. Microsoft also says secrets should not be used in production at all, which the guide doesn't stress. |
| 5 | `limits_before_approval[5]`: refresh tokens last 90 days for confidential clients and renew on use; 24 hours for a SPA redirect URI | correct | https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens | Matches. One exception the guide omits: email one-time-passcode users get 24 hours. |
| 6 | `verdict.approval_wait` and `review.typical_wait`: partner-account verification time is "not documented", "plan for days" | partly | https://learn.microsoft.com/en-us/partner-center/verification-responses | "Days" is right, but Microsoft does document it: "In most cases, the process takes three to five business days." The guide calls the figure undocumented when a primary number exists. |

**Missed**
- Graph's Outlook throttling applies per app per mailbox: 10,000 requests per 10 minutes, 4 concurrent requests, and 150 MB of uploads per 5 minutes. An agent that triages a mailbox in parallel hits the concurrency limit of 4 quickly. The guide doesn't mention it. Source: https://learn.microsoft.com/en-us/graph/throttling-limits

## salesforce

| # | Claim | Verdict | Source | Note |
|---|---|---|---|---|
| 1 | `limits_before_approval[1]` and `gotchas[1]`: since Spring '26, new Connected Apps can't be created by default (UI and Metadata API) except through package installation; re-enabling needs Support | correct | https://www.salesforce.com/blog/spring-26-release-architect-highlights/ | Matches word for word. |
| 2 | `limits_before_approval[2]`: refresh tokens expire after 30 days idle and rotate on use; production enforcement began November 2026 | partly | https://trailhead.salesforce.com/content/learn/modules/salesforce-architect-certification-maintenance-winter-27/discover-whats-new-with-platform-identity-and-access-management-for-winter-27 | Trailhead confirms the 30-day idle limit. Rotation is a per-app setting ("Enable Refresh Token Rotation") that partners were required to turn on by May 11, 2026; it is not documented as automatic for every app. The November 2026 production date appears only in third-party sources (SalesforceBen, Vantage Point). |
| 3 | `limits_before_approval[5]`: username-password flow stops Feb 20, 2027; device flow is restricted to local apps with a localhost callback from Nov 30, 2026 | correct | same Trailhead Winter '27 module | Both dates match. Trailhead adds that username-password is already blocked in orgs created from Summer '26, which the guide omits. |
| 4 | `verdict.cost`: customers need an API-enabled edition (Professional "only with a paid API add-on"); security review costs $999 per attempt | partly | https://developer.salesforce.com/docs/platform/isvforce/guide/dev-packages-rest-api-access.html (search-result text; 403 to fetcher) | Misses a condition: partners whose app passed security review can ask Salesforce to allowlist it for REST API calls into Group and Professional orgs without the add-on. The $999 comes from an undated Salesforce starter-pack PDF. The guide contradicts itself: `use_cases[appexchange-listing].verdict.cost` says "amount unpublished". |
| 5 | `use_cases[appexchange-listing].verdict.approval_wait`: 4-6 weeks per attempt (Salesforce estimate) | correct | https://developer.salesforce.com/docs/atlas.en-us.packagingGuide.meta/packageGuide/security_review_how_it_works.htm (search-result text; 403 to fetcher) | "Approximately 4–6 weeks after you submit" for an initial review. |
| 6 | `gotchas[2]`: since Sept 2025, users can't authorize uninstalled connected apps unless they hold "Approve Uninstalled Connected Apps" (or "Use Any API Client" under API Access Control) | correct | https://admin.salesforce.com/blog/2025/get-ready-for-changes-to-connected-app-usage-restrictions (search-result text; 403 to fetcher) | Matches the Salesforce Admins blog as relayed by search results. Existing connections keep working. |

**Missed**
- API calls draw on one org-wide daily allocation per 24 hours, shared by every integration in the org. Enterprise Edition gets 100,000 plus 1,000 per Salesforce license; Developer Edition is fixed at 15,000. Above the limit, calls fail with an error. An agent can use up a customer's shared API budget, and the guide never mentions it. Source: https://developer.salesforce.com/docs/platform/salesforce-app-limits-cheatsheet/guide/salesforce-app-limits-platform-api.html

## Patterns

- **No outright errors, but overstatement recurs.** "Only X and Y avoid…" (gmail #5) and "rotate on use" (salesforce #2) turn a narrower rule into a universal one. Look for "only", "all" and "always" in drafts.
- **Weak sourcing for costs.** Every dollar figure (CASA lab prices, the Salesforce review fee) comes from vendor or undated material, and those are the claims that drift: wrong ranges, one-time prices billed as yearly, and internal contradictions (salesforce `verdict.cost` against the listing use case).
- **"Undocumented" said too early.** Outlook calls partner verification time undocumented when Microsoft publishes 3-5 business days. "We found no number" claims need a second search.
- **Dates from third parties.** Enforcement dates sometimes rest only on blogs (Salesforce refresh-token enforcement). They need a primary source or an explicit flag.
- **Throughput and data-use limits are the blind spot.** Four of the five missed items are runtime rate or quota limits (Gmail quota units, HubSpot 110/10s, Graph per-mailbox limits, Salesforce daily API allocation). The fifth is a data-use term (Slack's API ToS on indexing and LLM training). The guides cover approval to launch well and running at scale poorly.
- **Numbers on caps, review windows and token lifetimes are reliable.** Every install cap, review window and token or secret lifetime we sampled matched the primary source exactly.
