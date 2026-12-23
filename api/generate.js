// POST /api/generate  { "app": "Calendly" }  ->  NDJSON stream of progress events,
// ending in {"type":"guide", guide} or {"type":"error", message}.
import { generateGuide, activeProvider } from "./_lib/providers.js";

export const config = { maxDuration: 300 };

const WINDOW_MS = 10 * 60 * 1000;
const PER_IP = Number(process.env.RATE_LIMIT_PER_10_MIN || 6);
const hits = new Map(); // best-effort, per serverless instance

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= PER_IP) return true;
  list.push(now);
  hits.set(ip, list);
  return false;
}

async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("allow", "POST");
    return res.end(JSON.stringify({ error: "POST only" }));
  }
  const body = await readJson(req);
  const app = String(body.app || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
  if (app.length < 2) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "Give an app name or website." }));
  }
  if (!activeProvider()) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: "Live generation is not configured on this deployment (set GROQ_API_KEY or ANTHROPIC_API_KEY)." }));
  }
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  if (limited(ip)) {
    res.statusCode = 429;
    return res.end(JSON.stringify({ error: "Too many generations from your network. Try again in a few minutes." }));
  }

  res.statusCode = 200;
  res.setHeader("content-type", "application/x-ndjson; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-accel-buffering", "no");
  const abort = new AbortController();
  req.on("close", () => { if (!res.writableEnded) abort.abort(); });
  const emit = (e) => { if (!res.writableEnded) res.write(JSON.stringify({ t: Date.now(), ...e }) + "\n"); };
  const heartbeat = setInterval(() => emit({ type: "ping" }), 10_000);

  try {
    const { guide, stats } = await generateGuide(app, emit, { signal: abort.signal });
    emit({ type: "guide", guide, stats });
  } catch (err) {
    console.error("generate failed:", err);
    const msg = err?.status === 401 ? "The server's API key was rejected." : err?.status === 429 ? "The free model quota is used up for the moment; try again in a minute (or tomorrow if the daily limit was hit)." : err?.status === 413 ? "The request was too large for the free tier's token limit." : String(err?.message || err).slice(0, 300);
    emit({ type: "error", message: msg });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
