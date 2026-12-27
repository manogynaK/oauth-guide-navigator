// Live checks an agent can run without any account: they produce "tested"
// evidence rather than claims copied from docs.
//   discover(domain)            OAuth/OIDC metadata, incl. dynamic client registration
//   checkUrl(url)               is this console/doc page live, where does it redirect, is it behind login
//   probeAuthorize(url, scope)  call the authorize endpoint with a fake client_id and record how it rejects it
import dns from "node:dns/promises";
import net from "node:net";

const UA = "oauth-guide-navigator/1.0 (setup-guide research probe)";
const TIMEOUT_MS = 8000;
const MAX_BODY = 300_000;

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7));
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

async function assertPublicHttps(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`not a valid URL: ${raw}`); }
  if (u.protocol !== "https:") throw new Error("only https URLs are probed");
  if (u.username || u.password) throw new Error("credentials in URL are not allowed");
  const host = u.hostname;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("private host");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("host resolves to a private address");
  return u;
}

// fetch with manual redirects so every hop is checked
async function safeFetch(raw, { maxHops = 5, accept = "*/*", maxBody = MAX_BODY } = {}) {
  const hops = [];
  let url = raw;
  for (let i = 0; i <= maxHops; i++) {
    const u = await assertPublicHttps(url);
    const res = await fetch(u, {
      redirect: "manual",
      headers: { "user-agent": UA, accept, "accept-language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const loc = res.headers.get("location");
    hops.push({ url: u.toString(), status: res.status, location: loc || undefined });
    if (res.status >= 300 && res.status < 400 && loc) {
      if (i === maxHops) return { res, hops, body: "" };
      url = new URL(loc, u).toString();
      continue;
    }
    const body = await readCapped(res, maxBody);
    return { res, hops, body };
  }
}

async function readCapped(res, max = MAX_BODY) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c)))).slice(0, max);
}

function readableStrings(b64) {
  try {
    const raw = Buffer.from(b64.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("latin1");
    return (raw.match(/[\x20-\x7e]{4,}/g) || []).join(" | ");
  } catch { return null; }
}

const titleOf = (html) => (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim().slice(0, 160);
const textSnippet = (html, n = 400) =>
  html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const LOGIN_HINT = /(sign[ -]?in|log[ -]?in|accounts\.google|login\.microsoftonline|\/login|\/signin|auth0|okta)/i;

export async function checkUrl(url) {
  const started = Date.now();
  try {
    const { res, hops, body } = await safeFetch(url, { accept: "text/html,*/*" });
    const final = hops.at(-1).url;
    return {
      ok: res.status < 400,
      status: res.status,
      final_url: final,
      redirected: hops.length > 1,
      behind_login: hops.length > 1 && LOGIN_HINT.test(final) && !LOGIN_HINT.test(url),
      title: titleOf(body),
      snippet: textSnippet(body, 300),
      ms: Date.now() - started,
    };
  } catch (e) {
    return { ok: false, error: String(e.message || e), ms: Date.now() - started };
  }
}

async function getJson(url) {
  try {
    const { res, body } = await safeFetch(url, { accept: "application/json" });
    if (res.status >= 400) return { url, status: res.status };
    try { return { url, status: res.status, json: JSON.parse(body) }; } catch { return { url, status: res.status, error: "not JSON" }; }
  } catch (e) {
    return { url, error: String(e.message || e) };
  }
}

// Try the well-known metadata documents on a host (and an optional issuer path).
export async function discover(domainOrIssuer) {
  let base = domainOrIssuer.trim();
  if (!/^https?:\/\//.test(base)) base = `https://${base}`;
  const u = new URL(base);
  // accept a full metadata URL too: strip any /.well-known/... suffix (and an issuer path after it)
  const path = u.pathname.replace(/\/\.well-known\/[^/]+.*$/, "").replace(/\/$/, "");
  const candidates = [
    `${u.origin}${path}/.well-known/openid-configuration`,
    `${u.origin}/.well-known/oauth-authorization-server${path}`,
    `${u.origin}/.well-known/oauth-protected-resource${path}`,
  ];
  if (path) candidates.push(`${u.origin}/.well-known/openid-configuration`, `${u.origin}/.well-known/oauth-authorization-server`);
  const results = await Promise.all([...new Set(candidates)].map(getJson));
  const found = results.filter((r) => r.json && typeof r.json === "object");
  const meta = Object.assign({}, ...found.map((r) => r.json));
  return {
    checked: results.map((r) => ({ url: r.url, status: r.status ?? null, error: r.error })),
    found: found.map((r) => r.url),
    issuer: meta.issuer,
    authorization_endpoint: meta.authorization_endpoint,
    token_endpoint: meta.token_endpoint,
    registration_endpoint: meta.registration_endpoint || null,
    supports_dynamic_client_registration: Boolean(meta.registration_endpoint),
    authorization_servers: meta.authorization_servers,
    pkce_methods: meta.code_challenge_methods_supported || null,
    grant_types: meta.grant_types_supported || null,
    scopes_supported_count: Array.isArray(meta.scopes_supported) ? meta.scopes_supported.length : null,
    scopes_sample: Array.isArray(meta.scopes_supported) ? meta.scopes_supported.slice(0, 25) : null,
    client_id_metadata_document_supported: Boolean(meta.client_id_metadata_document_supported),
    protected_resource: found.some((r) => /oauth-protected-resource/.test(r.url)),
  };
}

// Hit the authorize endpoint with an obviously fake client. How a provider
// rejects it tells us the endpoint is live and what it validates first.
export async function probeAuthorize(authorizeUrl, scope = "") {
  const started = Date.now();
  try {
    const u = new URL(authorizeUrl);
    u.searchParams.set("client_id", "oauth-guide-probe-invalid-client");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("redirect_uri", "https://example.com/oauth/callback");
    u.searchParams.set("state", "probe");
    if (scope) u.searchParams.set("scope", scope);
    const { res, hops, body } = await safeFetch(u.toString(), { accept: "text/html,*/*" });
    const errorParams = {};
    for (const h of hops) {
      if (!h.location) continue;
      try {
        const l = new URL(h.location, h.url);
        for (const k of ["error", "error_description", "error_code", "authError"]) if (l.searchParams.get(k)) errorParams[k] = l.searchParams.get(k);
        // Google packs the error into base64 protobuf: pull out the readable strings
        if (errorParams.authError) errorParams.authError_decoded = readableStrings(errorParams.authError);
      } catch {}
    }
    const text = textSnippet(body, 600);
    const errInBody = text.match(/(invalid[_ ]client|client[_ ]?id (is )?invalid|invalid client[_ ]?id|unauthorized_client|redirect_uri[_ ]mismatch|invalid redirect|AADSTS\d+|application .{0,40}(was not found|does not exist)|app (id|key) .{0,30}invalid)[^.]{0,160}/i)?.[0];
    const rejected = Boolean(errorParams.error || errorParams.authError || errorParams.error_code || errInBody);
    const loginPage = /sign[ -]?in|log[ -]?in/i.test(titleOf(body)) || hops.some((h) => /\/login|\/signin/i.test(new URL(h.url).pathname));
    return {
      reachable: true,
      final_status: res.status,
      hops: hops.map((h) => `${h.status} ${new URL(h.url).host}${new URL(h.url).pathname}`),
      error_params: errorParams,
      error_text: errInBody || null,
      page_title: titleOf(body),
      ms: Date.now() - started,
      rejected_fake_client: rejected,
      interpretation: rejected
        ? "Endpoint is live and explicitly rejected the fake client_id."
        : loginPage
          ? "Endpoint is live but showed a sign-in page first; it did not reveal whether it validates the client before login."
          : res.status < 400
            ? "Endpoint is live and returned a page without an explicit client error (may validate the client client-side or after login)."
            : `Endpoint answered HTTP ${res.status} without an explicit client error.`,
    };
  } catch (e) {
    return { reachable: false, error: String(e.message || e), ms: Date.now() - started };
  }
}

// Full readable text of a page (for checking that a cited fact appears in its source).
export async function fetchText(url) {
  try {
    // docs pages can carry >300KB of inline CSS/JS before the article text, so allow 3MB here
    const { res, body } = await safeFetch(url, { accept: "text/html,text/plain,*/*", maxBody: 3_000_000 });
    if (res.status >= 400) return { ok: false, status: res.status, text: "" };
    const text = body
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&#39;|&rsquo;|&lsquo;|&apos;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;|&ndash;/g, "-").replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");
    return { ok: true, status: res.status, text };
  } catch (e) {
    return { ok: false, error: String(e.message || e), text: "" };
  }
}

// Normalize page text and quotes the same way before comparing: case, smart quotes,
// dashes, commas, whitespace, and the space a stripped tag leaves before punctuation.
export function squash(s) {
  return String(s || "").toLowerCase()
    // markdown (some docs are served as markdown; models add backticks/bold to quotes)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]+/g, "").replace(/(^|\s)#{1,6}\s/g, "$1").replace(/(^|\s)_+|_+(\s|$)/g, "$1$2")
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u00a0\u200b]/g, " ").replace(/,/g, "").replace(/\s+/g, " ")
    .replace(/ ([.;:!?)\]'"])/g, "$1").replace(/([(\['"]) /g, "$1").trim();
}
export function quoteOnPage(quote, pageText) {
  const q = squash(quote).replace(/^["']|["']$/g, "").replace(/\.{3}|\u2026/g, "…");
  const text = squash(pageText);
  if (q.length < 12) return false;
  // allow quotes that elide text with "..."; each piece must be on the page
  if (q.split("…").map((x) => x.trim()).filter((x) => x.length >= 8).every((part) => text.includes(part.slice(0, 160)))) return true;
  // fuzzy fallback for small edits (a dropped word, different punctuation): at least
  // 85% of the quote's 4-word sequences must appear on the page, and at least 3 of them
  const words = q.replace(/[^a-z0-9' -]/g, " ").split(/\s+/).filter(Boolean);
  const flat = " " + text.replace(/[^a-z0-9' -]/g, " ").replace(/\s+/g, " ") + " ";
  const grams = [];
  for (let i = 0; i + 4 <= words.length; i++) grams.push(words.slice(i, i + 4).join(" "));
  if (grams.length < 3) return false;
  return grams.filter((g) => flat.includes(" " + g + " ")).length / grams.length >= 0.85;
}

// Composio's toolkit page is a structured source: read it with code, not a model.
export async function composioToolkit(appName) {
  const base = String(appName || "").toLowerCase().replace(/\(.*?\)/g, "").trim();
  const slugs = [...new Set([base.replace(/[^a-z0-9]+/g, ""), base.replace(/[^a-z0-9]+/g, "_"), base.split(/\s+/)[0], base.split(/\s+/).pop()])].filter((x) => x.length >= 2);
  for (const slug of slugs) {
    const url = `https://docs.composio.dev/toolkits/${slug}`;
    const page = await fetchText(url);
    if (!page.ok || page.text.length < 1000) continue;
    const t = page.text;
    const pick = (re) => (t.match(re) || [])[1]?.trim() || "";
    const managed = pick(/Composio-managed OAuth available\?\**\s*([A-Za-z/]+)/i);
    const auth = pick(/\*\*Auth:\*\*\s*([A-Z0-9_ ,/]+?)\s+-/);
    const redirect = pick(/Redirect URI\**\s*:?\s*`?(https:\/\/backend\.composio\.dev\/[^\s`]+)`?/i);
    if (!managed && !auth && !redirect) continue;
    return { url, slug, managed, auth, redirect };
  }
  return null;
}
