// Runs the live probes for every library app and writes docs/probe-results.json.
// These results are the "tested" evidence cited in library guides.
import fs from "node:fs";
import { discover, probeAuthorize, checkUrl } from "../api/_lib/probes.js";

const APPS = [
  { id: "github", discover: ["github.com"], authorize: "https://github.com/login/oauth/authorize", scope: "repo", pages: ["https://github.com/settings/applications/new", "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps"] },
  { id: "notion", discover: ["api.notion.com", "mcp.notion.com"], authorize: "https://api.notion.com/v1/oauth/authorize", scope: "", pages: ["https://www.notion.so/profile/integrations", "https://developers.notion.com/docs/authorization"] },
  { id: "slack", discover: ["slack.com"], authorize: "https://slack.com/oauth/v2/authorize", scope: "chat:write", pages: ["https://api.slack.com/apps", "https://api.slack.com/authentication/oauth-v2"] },
  { id: "gmail", discover: ["accounts.google.com"], authorize: "https://accounts.google.com/o/oauth2/v2/auth", scope: "https://www.googleapis.com/auth/gmail.readonly", pages: ["https://console.cloud.google.com/auth/overview", "https://support.google.com/cloud/answer/13464321"] },
  { id: "microsoft-outlook", discover: ["login.microsoftonline.com/common/v2.0"], authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", scope: "offline_access Mail.Read", pages: ["https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade", "https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview"] },
  { id: "hubspot", discover: ["app.hubspot.com", "mcp.hubspot.com"], authorize: "https://app.hubspot.com/oauth/authorize", scope: "crm.objects.contacts.read", pages: ["https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/oauth/oauth-quickstart-guide"] },
  { id: "linkedin", discover: ["www.linkedin.com/oauth"], authorize: "https://www.linkedin.com/oauth/v2/authorization", scope: "openid profile w_member_social", pages: ["https://www.linkedin.com/developers/apps/new", "https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access"] },
  { id: "salesforce", discover: ["login.salesforce.com"], authorize: "https://login.salesforce.com/services/oauth2/authorize", scope: "api refresh_token", pages: ["https://developer.salesforce.com/signup"] },
  { id: "instagram", discover: ["www.facebook.com"], authorize: "https://www.facebook.com/v21.0/dialog/oauth", scope: "instagram_basic", pages: ["https://developers.facebook.com/apps/", "https://developers.facebook.com/docs/app-review"] },
];

const only = process.argv.slice(2);
const out = { run_at: new Date().toISOString(), apps: {} };
for (const app of APPS.filter((a) => !only.length || only.includes(a.id))) {
  process.stdout.write(`probing ${app.id} ... `);
  const [disc, auth, pages] = await Promise.all([
    Promise.all(app.discover.map(discover)),
    probeAuthorize(app.authorize, app.scope),
    Promise.all(app.pages.map(async (p) => ({ url: p, ...(await checkUrl(p)) }))),
  ]);
  out.apps[app.id] = { discovery: disc, authorize_probe: { url: app.authorize, scope: app.scope, ...auth }, pages };
  console.log(`dcr=${disc.some((d) => d.supports_dynamic_client_registration)} authorize=${auth.reachable ? auth.final_status : "unreachable"}`);
}
fs.writeFileSync(new URL("../docs/probe-results.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("wrote docs/probe-results.json");
