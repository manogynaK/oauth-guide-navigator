# The 930 BYO list, tested against Composio's live catalog

The brief said there are about 930 bring-your-own (BYO) entries, about 685 of them `_MCP`, and that this was a hypothesis to test. I didn't have the list, so I rebuilt it from Composio's public catalog with [catalog-scan.mjs](../scripts/catalog-scan.mjs) on 2026-12-27. Raw data is in [catalog/](catalog/).

## 1. The numbers match exactly

| | Count |
|---|---|
| Toolkits on docs.composio.dev/toolkits | 2,580 |
| Auth needs credentials **and** "Composio-managed OAuth available? No" (= BYO) | **930** |
| …of which `_MCP` toolkits | **685** |
| …of which classic OAuth apps (Shopify, Auth0, Azure DevOps, Anaplan…) | 245 |

Of the 685 BYO `_MCP` toolkits, Composio lists **678 as `DCR_OAUTH`**: the MCP server registers its own client, so by design there's no developer-portal app to create. The other 7 are plain OAuth2 (4), OAuth plus API key (2) and server-to-server OAuth (1).

## 2. Do the MCP servers really support automatic registration?

For each `_MCP` toolkit I looked for its hosted server, accepting only URLs on the vendor's own domain. Sources were the official MCP registry (registry.modelcontextprotocol.io) and common URL patterns. I then read the server's OAuth metadata (GET only).

- **458 of 685 servers located.** Third-party wrappers were excluded, for example `stripe.insightfulmcp.com` and `notionscheduler.app`.
- **All 458 advertise a dynamic client registration endpoint** (RFC 7591).
- **About 200 also support Client ID Metadata Documents**, the newer MCP way to skip registration entirely.
- **227 weren't located** by these methods (for example Asana, HubSpot, Figma, PayPal, Sentry). They are *unknown*, not failures.

## 3. But "no app needed" can still break in production

Advertising registration doesn't mean accepting *your* callback. I registered one public test client per server, with this project's hosted callback as the only redirect URI. That covered 6 hand-picked servers plus a spread-out sample of 30 from the list (Linear appears in both), so 35 servers in all.

| Result | Servers |
|---|---|
| Hosted callback accepted | **32 of 35** (Notion, Linear, Atlassian, Sentry, Canva, ClickUp, Klaviyo, PostHog, Descript, …) |
| Hosted callback **rejected, localhost accepted** | **3 of 35:** Vercel ("not approved for use by this authorization server"), Intercom ("not in the allowlist, reach out to Intercom Customer Support"), Typeform ("redirect_uri domain not allowed") |

So about **1 in 12** servers that look "no app needed" works on a laptop and fails for a hosted agent, and nothing shows that until production. Composio's own catalog lists Intercom MCP as **API key**, not DCR, which fits an allowlist problem with Composio's callback. That last point is inferred, not confirmed.

Caveats: the sample is 35 servers. I tested with *my* callback, not Composio's (`backend.composio.dev`), which may already be allowlisted by some vendors. Each registration created a real, unused client record named "OAuth Guide Navigator (registration test)".

## What this means for the product

1. **Guides should focus on the 245, not the 930.** The 685 MCP entries mostly need no app; the 245 classic OAuth apps are where approval waits, scope reviews and app setup actually live.
2. **For MCP entries the risk is the callback allowlist, not setup.** Composio is the party that can test this properly: a scheduled registration probe with Composio's own callback against every DCR toolkit would flag allowlist rejections (like Vercel, Intercom and Typeform for us) before users hit them.
3. **Track the 227 servers no public source points to.** Composio knows their URLs; a probe run from inside Composio would cover 100%.
