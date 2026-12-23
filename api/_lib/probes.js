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
async function safeFetch(raw, { maxHops = 5, accept = "*/*" } = {}) {
  const hops = [];
  let url = raw;
  for (let i = 0; i <= maxHops; i++) {
    const u = await assertPublicHttps(url);
    const res = await fetch(u, {
      redirect: "manual",
      headers: { "user-agent": UA, accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const loc = res.headers.get("location");
    hops.push({ url: u.toString(), status: res.status, location: loc || undefined });
    if (res.status >= 300 && res.status < 400 && loc) {
      if (i === maxHops) return { res, hops, body: "" };
      url = new URL(loc, u).toString();
      continue;
    }
    const body = await readCapped(res);
    return { res, hops, body };
  }
}

async function readCapped(res) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < MAX_BODY) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c)))).slice(0, MAX_BODY);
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
    const { res, body } = await safeFetch(url, { accept: "text/html,text/plain,*/*" });
    if (res.status >= 400) return { ok: false, status: res.status, text: "" };
    const text = body
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")
      .replace(/\s+/g, " ");
    return { ok: true, status: res.status, text };
  } catch (e) {
    return { ok: false, error: String(e.message || e), text: "" };
  }
}
