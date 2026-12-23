// Real-world check for "no OAuth app needed" MCP servers: does automatic client
// registration (RFC 7591 dynamic client registration) accept a HOSTED callback?
// For each server: discover metadata, then register one public client whose only
// redirect URI is this project's own hosted URL. This creates a real (unused) client
// record on the provider, named as a test. No user data and no tokens are involved.
// Writes docs/dcr-results.json.   Usage: node scripts/dcr-test.mjs
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover } from "../api/_lib/probes.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CALLBACK = "https://oauth-guide-navigator.vercel.app/callback";
const TARGETS = [
  { app: "Notion MCP", host: "https://mcp.notion.com/mcp" },
  { app: "Linear MCP", host: "https://mcp.linear.app/mcp" },
  { app: "Vercel MCP", host: "https://mcp.vercel.com" },
  { app: "Intercom MCP", host: "https://mcp.intercom.com/mcp" },
  { app: "Atlassian MCP", host: "https://mcp.atlassian.com/v1/sse" },
  { app: "Sentry MCP", host: "https://mcp.sentry.dev/mcp" },
  { app: "Asana MCP", host: "https://mcp.asana.com/sse" },
];

async function register(endpoint) {
  const body = {
    client_name: "OAuth Guide Navigator (registration test)",
    redirect_uris: [CALLBACK],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
  try {
    const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return {
      status: res.status,
      accepted: res.status >= 200 && res.status < 300 && Boolean(json?.client_id),
      // keep what matters, never the full record (it can include a registration access token)
      client_id_issued: Boolean(json?.client_id),
      redirect_uris_echoed: json?.redirect_uris || null,
      token_endpoint_auth_method: json?.token_endpoint_auth_method || null,
      error: json?.error || (res.status >= 300 ? text.slice(0, 200) : null),
      error_description: json?.error_description || null,
    };
  } catch (e) {
    return { status: null, accepted: false, error: String(e.message || e) };
  }
}

const out = { tested_at: new Date().toISOString(), callback: CALLBACK, results: [] };
for (const t of TARGETS) {
  const d = await discover(t.host);
  const row = { app: t.app, host: t.host, metadata_found: d.found, registration_endpoint: d.registration_endpoint || null, pkce: d.pkce_methods || [] };
  if (d.registration_endpoint) Object.assign(row, { registration: await register(d.registration_endpoint) });
  out.results.push(row);
  const r = row.registration;
  console.log(`${t.app.padEnd(15)} ${!d.found.length ? "no metadata" : !row.registration_endpoint ? "metadata, no registration endpoint" : r.accepted ? `ACCEPTED hosted callback (HTTP ${r.status})` : `REJECTED (HTTP ${r.status}) ${r.error || ""} ${r.error_description || ""}`.slice(0, 160)}`);
}
await fs.writeFile(path.join(root, "docs", "dcr-results.json"), JSON.stringify(out, null, 2) + "\n");
