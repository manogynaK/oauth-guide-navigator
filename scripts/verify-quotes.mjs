// Deterministic source check for the library: for every evidence item with a quote,
// fetch the cited page and check the quote is on it. Writes quote_check
// (found / not_found / unreadable) into guides/*.json and a report to docs/quote-check.json.
// Usage: node scripts/verify-quotes.mjs [guide-id ...]
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, quoteOnPage } from "../api/_lib/probes.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "guides");
const only = process.argv.slice(2);
const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json") && f !== "index.json" && (!only.length || only.includes(f.replace(/\.json$/, ""))));

const pages = new Map();
const getPage = (url) => {
  if (!pages.has(url)) pages.set(url, fetchText(url));
  return pages.get(url);
};

const report = { checked_at: new Date().toISOString(), guides: {} };
for (const f of files) {
  const file = path.join(dir, f);
  const g = JSON.parse(await fs.readFile(file, "utf8"));
  const rows = [];
  for (const e of g.evidence || []) {
    if (!e.quote || !/^https?:\/\//.test(e.url || "")) continue;
    const page = await getPage(e.url);
    let result;
    if (!page.ok || page.text.length < 400) result = "unreadable";
    else result = quoteOnPage(e.quote, page.text) ? "found" : "not_found";
    e.quote_check = result;
    rows.push({ id: e.id, result, url: e.url, status: page.status || page.error || "", quote: e.quote.slice(0, 120) });
  }
  await fs.writeFile(file, JSON.stringify(g, null, 2) + "\n");
  const count = (r) => rows.filter((x) => x.result === r).length;
  report.guides[g.id] = { found: count("found"), not_found: count("not_found"), unreadable: count("unreadable"), rows };
  console.log(`${g.id.padEnd(20)} found ${count("found")}  not found ${count("not_found")}  unreadable ${count("unreadable")}`);
  for (const r of rows.filter((x) => x.result !== "found")) console.log(`   ${r.result.padEnd(10)} ${r.id} ${r.url} (${r.status})`);
}
if (!only.length) await fs.writeFile(path.join(root, "docs", "quote-check.json"), JSON.stringify(report, null, 2) + "\n");
