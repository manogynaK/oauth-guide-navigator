// Scheduled re-check (the path from 9 guides to 100): fingerprint every page the
// library cites. On the next run, flag pages whose text changed, pages that now
// fail, and quotes that vanished, so a human re-checks only the guides affected.
// Run it daily (cron / GitHub Actions / Vercel cron). Usage: node scripts/recheck.mjs
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { fetchText, squash, quoteOnPage } from "../api/_lib/probes.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "guides");
const stateFile = path.join(root, "docs", "source-hashes.json");
const prev = JSON.parse(await fs.readFile(stateFile, "utf8").catch(() => "{}"));
const sources = {}; // url -> { guides:Set, quotes:[{guide,id,quote}] }

for (const f of (await fs.readdir(dir)).filter((f) => f.endsWith(".json") && f !== "index.json")) {
  const g = JSON.parse(await fs.readFile(path.join(dir, f), "utf8"));
  for (const e of g.evidence || []) {
    if (!/^https?:\/\//.test(e.url || "") || e.kind === "tested") continue;
    const s = (sources[e.url] ||= { guides: new Set(), quotes: [] });
    s.guides.add(g.id);
    if (e.quote) s.quotes.push({ guide: g.id, id: e.id, quote: e.quote });
  }
}

const next = { checked_at: new Date().toISOString(), pages: {} };
const flags = [];
const urls = Object.keys(sources);
for (let i = 0; i < urls.length; i += 6) {
  await Promise.all(urls.slice(i, i + 6).map(async (url) => {
    const page = await fetchText(url);
    // drop per-request noise (session ids, nonces, cache-busters) before fingerprinting
    const text = squash(page.text).replace(/\b\d{9,}\b/g, "#").replace(/\b[a-z0-9_-]{24,}\b/gi, "#");
    const hash = page.ok && text.length > 400 ? crypto.createHash("sha256").update(text).digest("hex").slice(0, 16) : null;
    const lost = page.ok ? sources[url].quotes.filter((q) => !quoteOnPage(q.quote, page.text)).map((q) => `${q.guide}/${q.id}`) : [];
    next.pages[url] = { hash, status: page.status || page.error || null, guides: [...sources[url].guides] };
    const before = prev.pages?.[url];
    const why = [];
    if (!page.ok) why.push(`fetch failed (${page.status || page.error})`);
    else if (before?.hash && hash && before.hash !== hash) why.push("page text changed");
    if (lost.length) why.push(`quote no longer on page: ${lost.join(", ")}`);
    if (why.length) flags.push({ url, guides: [...sources[url].guides], why });
  }));
}
next.flags = flags;
await fs.writeFile(stateFile, JSON.stringify(next, null, 2) + "\n");
console.log(`${urls.length} cited pages checked${prev.checked_at ? ` against ${prev.checked_at.slice(0, 10)}` : " (first run: baseline saved)"}.`);
if (!flags.length) console.log("No changes that need a human.");
for (const f of flags) console.log(`- [${f.guides.join(", ")}] ${f.why.join("; ")}\n    ${f.url}`);
