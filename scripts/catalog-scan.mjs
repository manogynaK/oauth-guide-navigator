// Tests the brief's hypothesis on Composio's real catalog: "most BYO entries are _MCP
// toolkits, so no OAuth app is needed". Three phases, all cached in docs/catalog/:
//   1. list   every toolkit on docs.composio.dev/toolkits, then read each toolkit page
//             (markdown) for its auth type and whether Composio offers managed OAuth
//   2. find   each _MCP toolkit's hosted server URL (vendor domain from the catalog logo,
//             the official MCP registry, common URL patterns), then read its OAuth metadata
//             (GET only): does it advertise dynamic client registration (DCR)?
//   3. --register N: on a sample of N DCR servers, register one public test client with this
//             project's hosted callback (and localhost if rejected), like dcr-test.mjs
// Usage: node scripts/catalog-scan.mjs [--register 30]
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, discover } from "../api/_lib/probes.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "docs", "catalog");
await fs.mkdir(out, { recursive: true });
const args = process.argv.slice(2);
const registerN = args.includes("--register") ? Number(args[args.indexOf("--register") + 1] || 30) : 0;
const HOSTED = "https://oauth-guide-navigator.vercel.app/callback";
const LOCAL = "http://localhost:8787/callback";

const readJson = async (f, d) => JSON.parse(await fs.readFile(path.join(out, f), "utf8").catch(() => JSON.stringify(d)));
const writeJson = (f, v) => fs.writeFile(path.join(out, f), JSON.stringify(v, null, 2) + "\n");
async function pool(items, n, fn) {
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
      if (++done % 100 === 0) console.log(`  ${done}/${items.length}`);
    }
  }));
}

// ---------- 1. catalog ----------
let catalog = await readJson("toolkits.json", []);
if (!catalog.length) {
  console.log("Phase 1: reading docs.composio.dev/toolkits");
  const res = await fetch("https://docs.composio.dev/toolkits", { headers: { "user-agent": "oauth-guide-navigator catalog scan", "accept-language": "en" } });
  const html = await res.text();
  const seen = new Map();
  for (const r of html.matchAll(/href="\/toolkits\/([a-z0-9_]+)"[\s\S]*?<img src="([^"]+)"[\s\S]*?<span class="truncate[^"]*">([^<]+)<\/span>/g)) {
    if (!seen.has(r[1])) seen.set(r[1], { slug: r[1], name: r[3].replace(/&amp;/g, "&"), logo: r[2] });
  }
  catalog = [...seen.values()];
  console.log(`  ${catalog.length} toolkits; reading each toolkit page for auth details`);
  await pool(catalog, 10, async (t) => {
    const r = await fetch(`https://docs.composio.dev/toolkits/${t.slug}.md`, { headers: { "user-agent": "oauth-guide-navigator catalog scan" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const md = r?.ok ? await r.text() : "";
    const pick = (re) => (md.match(re) || [])[1]?.trim() || "";
    t.auth = pick(/\*\*Auth:\*\*\s*([^\n]+)/).replace(/\s+$/, "");
    t.managed = pick(/Composio-managed OAuth available\?\**\s*([A-Za-z/]+)/i);
    t.category = pick(/\*\*Category:\*\*\s*([^\n]+)/);
    t.description = (md.split(/\n#\s[^\n]+\n/)[1] || "").trim().split("\n")[0].slice(0, 200);
  });
  await writeJson("toolkits.json", catalog);
}

// ---------- 2. find MCP servers and read their metadata ----------
const AGGREGATORS = /(smithery|pipedream|zapier|composio|mcp\.so|glama|klavis|make\.com|n8n|rube|toolhouse|mcpize|apify)/i;
const mcps = catalog.filter((t) => t.slug.endsWith("_mcp"));
const servers = await readJson("mcp-servers.json", {});
const todo = mcps.filter((t) => !(t.slug in servers));
if (todo.length) console.log(`Phase 2: locating ${todo.length} MCP servers (GET-only metadata discovery)`);

const baseWord = (t) => t.slug.replace(/_mcp$/, "").replace(/_/g, "");
function registrableLabel(host) {
  const parts = host.toLowerCase().split(".");
  // handle two-part public suffixes like co.uk / com.au loosely
  const i = parts.length >= 3 && /^(co|com|net|org|gov|ac)$/.test(parts.at(-2)) ? parts.length - 3 : parts.length - 2;
  return (parts[i] || "").replace(/[^a-z0-9]/g, "");
}
function isFirstParty(host, t) {
  const label = registrableLabel(host);
  const words = [baseWord(t), t.slug.replace(/_mcp$/, "").split("_")[0]];
  try { words.push(registrableLabel(new URL(t.logo).hostname)); } catch {}
  return words.filter((w) => w && w.length >= 3 && !/composio|githubusercontent|gstatic|cloudfront/.test(w)).includes(label);
}
function domainsFor(t) {
  const d = new Set();
  try {
    const h = new URL(t.logo).hostname.replace(/^www\./, "");
    if (!/composio\.dev|githubusercontent|gstatic|googleusercontent|cloudfront|cdn|imgix|wikimedia|clearbit|brandfetch|favicon/.test(h)) d.add(h.split(".").slice(-2).join("."));
  } catch {}
  const w = baseWord(t);
  for (const tld of ["com", "ai", "io"]) d.add(`${w}.${tld}`);
  return [...d];
}
async function registryCandidates(t) {
  const w = baseWord(t);
  const r = await fetch(`https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(t.name.replace(/\s*MCP$/i, ""))}&limit=30`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r?.ok) return [];
  const j = await r.json().catch(() => ({}));
  const urls = [];
  for (const s of j.servers || []) {
    for (const rem of s.server?.remotes || []) {
      let h = "";
      try { h = new URL(rem.url).hostname; } catch { continue; }
      // first-party only: the vendor must BE the registrable domain (mcp.vercel.com for
      // vercel), not merely appear in it (stripe.insightfulmcp.com, notionscheduler.app)
      if (isFirstParty(h, t) && !AGGREGATORS.test(h) && !/\{/.test(rem.url)) urls.push(rem.url);
    }
  }
  return [...new Set(urls)];
}
async function tryServer(url, { requireResource = false } = {}) {
  const d = await discover(url).catch(() => null);
  if (!d?.found?.length) return null;
  // a site's general login metadata isn't proof of an MCP server: for guessed URLs,
  // require the MCP-specific protected-resource document
  if (requireResource && !d.protected_resource) return null;
  // protected-resource metadata points at the authorization server: follow it
  const as = Array.isArray(d.authorization_servers) ? d.authorization_servers[0] : null;
  if (as && !d.registration_endpoint) {
    const a = await discover(as).catch(() => null);
    if (a?.found?.length) {
      return { ...d, found: [...d.found, ...a.found], registration_endpoint: a.registration_endpoint, supports_dynamic_client_registration: a.supports_dynamic_client_registration, client_id_metadata_document_supported: a.client_id_metadata_document_supported, pkce_methods: a.pkce_methods };
    }
  }
  return d;
}

await pool(todo, 16, async (t) => {
  const tried = [];
  let hit = null, source = "";
  const reg = await registryCandidates(t);
  for (const u of reg) { tried.push(u); hit = await tryServer(u); if (hit) { source = "mcp-registry"; break; } }
  if (!hit) {
    for (const dom of domainsFor(t)) {
      for (const u of [`https://mcp.${dom}/mcp`, `https://mcp.${dom}/sse`, `https://${dom}/mcp`]) {
        tried.push(u);
        hit = await tryServer(u, { requireResource: true });
        if (hit) { source = "url-pattern"; break; }
      }
      if (hit) break;
    }
  }
  servers[t.slug] = hit
    ? { url: tried.at(-1), source, metadata: hit.found, registration_endpoint: hit.registration_endpoint || null, dcr: Boolean(hit.supports_dynamic_client_registration), cimd: Boolean(hit.client_id_metadata_document_supported), pkce: hit.pkce_methods || [] }
    : { url: null, tried: tried.length };
});
await writeJson("mcp-servers.json", servers);

// ---------- 3. registration sample ----------
let regs = await readJson("registrations.json", {});
if (registerN) {
  const pool2 = mcps.filter((t) => servers[t.slug]?.registration_endpoint && !(t.slug in regs));
  // spread the sample across the list instead of taking the first N alphabetically
  const step = Math.max(1, Math.floor(pool2.length / registerN));
  const sample = pool2.filter((_, i) => i % step === 0).slice(0, registerN - Object.keys(regs).length);
  console.log(`Phase 3: registering a test client on ${sample.length} DCR servers`);
  const register = async (endpoint, cb) => {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, signal: AbortSignal.timeout(12_000), body: JSON.stringify({ client_name: "OAuth Guide Navigator (registration test)", redirect_uris: [cb], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) });
      const text = await r.text();
      let j = {};
      try { j = JSON.parse(text); } catch {}
      return { status: r.status, accepted: r.ok && Boolean(j.client_id), error: j.error || null, error_description: (j.error_description || (r.ok ? "" : text)).slice(0, 200) };
    } catch (e) { return { status: null, accepted: false, error: String(e.message || e).slice(0, 120) }; }
  };
  for (const t of sample) {
    const ep = servers[t.slug].registration_endpoint;
    const hosted = await register(ep, HOSTED);
    const local = hosted.accepted ? null : await register(ep, LOCAL);
    regs[t.slug] = { endpoint: ep, hosted, localhost: local, tested_at: new Date().toISOString().slice(0, 10) };
    console.log(`  ${t.slug.padEnd(28)} hosted ${hosted.accepted ? "ACCEPTED" : `rejected ${hosted.status} ${hosted.error || ""}`}${local ? ` | localhost ${local.accepted ? "accepted" : "rejected " + local.status}` : ""}`);
  }
  await writeJson("registrations.json", regs);
}

// ---------- summary ----------
const count = (arr, f) => arr.reduce((a, x) => ((a[f(x)] = (a[f(x)] || 0) + 1), a), {});
const isByo = (t) => t.managed === "No"; // OAuth toolkit with no Composio-managed app: bring your own (the brief's 930)
const byo = catalog.filter(isByo);
const found = mcps.filter((t) => servers[t.slug]?.url);
const summary = {
  scanned_at: new Date().toISOString().slice(0, 10),
  toolkits: catalog.length,
  pages_read: catalog.filter((t) => t.auth).length,
  auth_types_all: count(catalog.filter((t) => t.auth), (t) => t.auth),
  managed_oauth: count(catalog.filter((t) => t.managed), (t) => t.managed),
  byo_no_managed_app: byo.length,
  byo_that_are_mcp: byo.filter((t) => t.slug.endsWith("_mcp")).length,
  mcp_toolkits: mcps.length,
  mcp_auth_types: count(mcps, (t) => t.auth || "unknown"),
  mcp_servers_located: found.length,
  mcp_located_by: count(found, (t) => servers[t.slug].source),
  mcp_located_advertising_dcr: found.filter((t) => servers[t.slug].dcr).length,
  mcp_located_cimd: found.filter((t) => servers[t.slug].cimd).length,
  registration_sample: Object.keys(regs).length,
  sample_hosted_accepted: Object.values(regs).filter((r) => r.hosted.accepted).length,
  sample_hosted_rejected_localhost_ok: Object.values(regs).filter((r) => !r.hosted.accepted && r.localhost?.accepted).length,
  sample_both_rejected: Object.values(regs).filter((r) => !r.hosted.accepted && !r.localhost?.accepted).length,
};
await writeJson("summary.json", summary);
console.log(JSON.stringify(summary, null, 2));
