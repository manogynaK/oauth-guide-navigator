// OAuth Guide Navigator — vanilla JS single-page app.
const $app = document.getElementById("app");
const state = { index: null, guides: {}, run: null, current: null };

const DIFF = {
  easy: { label: "Easy", blurb: "Self-serve. Production-ready the same day." },
  moderate: { label: "Moderate", blurb: "Self-serve with extra setup, or a light review." },
  hard: { label: "Hard", blurb: "Review or partner approval for the scopes most agents need." },
  very_hard: { label: "Very hard", blurb: "Formal review plus business or security verification. Weeks." },
};
const KIND = {
  tested: { label: "Tested", tip: "We ran a live check against the provider" },
  docs: { label: "Official", tip: "Official provider documentation" },
  community: { label: "Community report", tip: "Forum, blog or third-party source" },
  inferred: { label: "Inferred", tip: "Reasoning without a direct source, or a claim that failed our source check" },
  unknown: { label: "Unknown", tip: "We looked and found no published answer" },
};
const OWNER = {
  agent: { label: "Agent can do", icon: "🤖" },
  shared: { label: "Agent drafts, you submit", icon: "🤝" },
  you: { label: "You must do", icon: "👤" },
  provider: { label: "Provider decides", icon: "⏳" },
};
const TIER = { basic: "Self-serve", sensitive: "Needs review", restricted: "Review + security assessment", approval_required: "Application / partner", paid: "Paid plan" };
const AUD = { external: "Other companies' users", own_org: "Only my own workspace" };
const CB = { hosted: "Hosted URL (production)", localhost: "localhost (development)" };

// ---------- utils ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : "");
const link = (u, text) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text || u)}</a>` : esc(text || ""));
const pill = (cls, text, title = "") => `<span class="pill ${cls}"${title ? ` title="${esc(title)}"` : ""}>${text}</span>`;
const diffPill = (d) => pill(`d-${d}`, esc(DIFF[d]?.label || d));
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}
async function copy(text, msg = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt("Copy this:", text); }
}
// "Same day for X; more detail (note)" -> ["Same day for X", "more detail (note)"]
function splitLead(t) {
  const str = String(t ?? "");
  const m = str.match(/^(.{4,60}?)(?:;\s+|\.\s+|\s+\(|,\s+(?=but|unless|except|then|longer|beyond|plus|mostly))(.*)$/s);
  return m ? [m[1].trim(), m[2].replace(/\)$/, "").trim()] : [str, ""];
}
const lead = (t) => { const [a, b] = splitLead(t); return b ? `<span title="${esc(t)}">${esc(a)}</span>` : esc(a); };
const tileVal = (t) => { const [a, b] = splitLead(t); return `${esc(a)}${b ? `<div class="more">${esc(b)}</div>` : ""}`; };
const norm = (s) => String(s || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").replace(/\.(com|io|so|dev|ai|co|app|net|org|us)$/, "").replace(/[^a-z0-9]+/g, "");
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Share generated guides without a database: deflate + base64url in the URL hash.
async function encodeGuide(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buf = new Uint8Array(await new Response(cs).arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function decodeGuide(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(ds).text());
}

async function loadIndex() {
  if (!state.index) state.index = await fetch("/guides/index.json").then((r) => r.json()).catch(() => []);
  return state.index;
}
async function loadExamples() {
  if (!state.examples) state.examples = await fetch("/examples/index.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
  return state.examples;
}
async function loadExample(id) {
  const r = await fetch(`/examples/${encodeURIComponent(id)}.json`);
  if (!r.ok) throw new Error("not found");
  return r.json();
}
async function loadGuide(id) {
  if (!state.guides[id]) {
    const r = await fetch(`/guides/${encodeURIComponent(id)}.json`);
    if (!r.ok) throw new Error("not found");
    state.guides[id] = await r.json();
  }
  return state.guides[id];
}
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const recent = {
  list: () => store.get("ogn:recent", []),
  add(entry) { store.set("ogn:recent", [entry, ...recent.list().filter((e) => e.key !== entry.key)].slice(0, 8)); },
};
// The developer's use-case answers, remembered across pages.
const useCase = {
  get: () => ({ capability: "", audience: "external", callback: "hosted", ...store.get("ogn:usecase", {}) }),
  set: (patch) => store.set("ogn:usecase", { ...useCase.get(), ...patch }),
};

// Library matching: exact name/domain, substring, then typo tolerance.
function matchLibrary(index, q) {
  const n = norm(q);
  if (!n) return { exact: null, close: [] };
  const fields = (g) => [g.id, g.app, g.provider, g.website].map(norm);
  const exact = index.find((g) => norm(g.app) === n || g.id === n || norm(g.website) === n || norm(g.app.split(" (")[0]) === n);
  const sub = index.filter((g) => fields(g).some((f) => f.includes(n) || (n.length > 3 && n.includes(f) && f.length > 3)));
  const fuzzy = index.filter((g) => !sub.includes(g) && [g.id, norm(g.app.split(" (")[0])].some((f) => lev(f, n) <= (n.length > 6 ? 2 : 1)));
  return { exact, close: [...sub, ...fuzzy] };
}

// ---------- router ----------
function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, qs] = raw.split("?");
  return { path, params: new URLSearchParams(qs || "") };
}
async function route() {
  const { path, params } = parseHash();
  window.scrollTo(0, 0);
  try {
    if (path === "/" || path === "") return renderHome();
    if (path === "/method") return renderMethod();
    if (path === "/blocker") return renderBlocker(params);
    if (path.startsWith("/guide/")) return renderGuide(await loadGuide(decodeURIComponent(path.slice(7))), { source: "library", params });
    if (path.startsWith("/g/")) return renderGuide(await decodeGuide(path.slice(3)), { source: "shared", hash: path, params });
    if (path.startsWith("/live/")) return renderLive(decodeURIComponent(path.slice(6)));
    if (path.startsWith("/example/")) {
      const x = await loadExample(decodeURIComponent(path.slice(9)));
      renderGuide(x.guide, { source: "example", hash: path, params });
      // banner + the recorded run log, so reviewers see the real run without spending quota
      const ICON = { search: "🔎", probe: "🧪", probe_result: "↳", note: "•", status: "…", resolve: "?", fetch: "📄" };
      const banner = document.createElement("details");
      banner.className = "box sec example-run";
      banner.innerHTML = `<summary><h2>📼 Recorded live run · ${esc(x.recorded_at.slice(0, 10))} · ${x.stats?.fallback ? "mostly written by the small fallback model (gpt-oss-20b), less accurate" : "openai/gpt-oss-120b"} · ${esc(x.events.at(-1)?.s ?? "")}s</h2></summary>
        <div class="sec-body"><p class="sub">This guide was generated by the live agent for the use case “${esc(x.use_case.capability || "general")}” and saved, so you can see a real run without spending the free model quota. It is unreviewed agent output. To run it yourself, search the app on the home page.</p>
        <ol class="runlog">${x.events.filter((e) => e.type !== "search_result").map((e) => `<li><span class="t">${e.s}s</span> ${ICON[e.type] || "•"} ${esc(e.label)}</li>`).join("")}</ol></div>`;
      $app.querySelector(".g-head")?.after(banner);
      return;
    }
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="box"><h2>Couldn't open that page</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Back to library</a></div>`;
    return;
  }
  renderHome();
}
window.addEventListener("hashchange", route);

// One delegated handler for guide pages.
$app.addEventListener("click", (e) => {
  const g = state.current;
  const chip = e.target.closest("[data-ev]");
  const jump = e.target.closest("[data-jump]");
  const art = e.target.closest("[data-art]");
  if (chip) {
    const el = document.getElementById(`ev-${chip.dataset.ev}`);
    const det = el?.closest("details");
    if (det) det.open = true;
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("flash");
    setTimeout(() => el?.classList.remove("flash"), 1600);
  } else if (jump) {
    e.preventDefault();
    const target = document.querySelector(jump.getAttribute("href"));
    if (target?.tagName === "DETAILS") target.open = true;
    target?.scrollIntoView({ behavior: "smooth" });
  } else if (art && g) {
    copy(g.artifacts[Number(art.dataset.art)].content, "Copied");
  }
});

// ---------- home ----------
function useCaseForm(uc, { compact = false } = {}) {
  return `
    <div class="uc-form ${compact ? "compact" : ""}">
      <label class="uc-q"><span>1. What will your agent do?</span>
        <input id="uc-cap" value="${esc(uc.capability)}" placeholder="e.g. send emails, read and triage the inbox, post in channels" /></label>
      <div class="uc-q"><span>2. Who will connect?</span>
        <div class="seg" data-seg="audience">${Object.entries(AUD).map(([k, v]) => `<button type="button" data-val="${k}" class="${uc.audience === k ? "on" : ""}">${v}</button>`).join("")}</div></div>
      <div class="uc-q"><span>3. Where is your OAuth callback?</span>
        <div class="seg" data-seg="callback">${Object.entries(CB).map(([k, v]) => `<button type="button" data-val="${k}" class="${uc.callback === k ? "on" : ""}">${v}</button>`).join("")}</div></div>
    </div>`;
}
function bindUseCaseForm(root, onChange) {
  root.querySelectorAll(".seg button").forEach((b) =>
    b.addEventListener("click", () => {
      const seg = b.closest(".seg");
      seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      useCase.set({ [seg.dataset.seg]: b.dataset.val });
      onChange?.();
    }),
  );
  root.querySelector("#uc-cap")?.addEventListener("change", (e) => { useCase.set({ capability: e.target.value.trim() }); onChange?.(); });
}

async function renderHome() {
  document.title = "OAuth Guide Navigator";
  const index = await loadIndex();
  const byDiff = Object.keys(DIFF).map((d) => ({ d, apps: index.filter((g) => g.difficulty === d) }));
  const rec = recent.list();
  const uc = useCase.get();
  loadExamples().then((ex) => {
    const el = document.getElementById("examples");
    if (!el || !ex.length) return;
    el.innerHTML = `<div class="section-title"><h2>Recorded live runs</h2><span>apps outside the library, researched live by the agent · unreviewed</span></div>
      <div class="grid">${ex.map((e) => `
        <a class="card" href="#/example/${esc(e.id)}">
          <div class="row"><h3>${esc(e.app)}</h3>${diffPill(e.difficulty)}</div>
          <div class="headline">${esc(e.headline)}</div>
          <div class="sub">${pill("badge-live", "Live agent")} for “${esc(e.capability)}” · ${e.seconds}s${e.fallback ? " · small fallback model" : ""}</div>
        </a>`).join("")}</div>`;
  });
  $app.innerHTML = `
    <section class="hero">
      <h1>Can you launch with this app, when, and what could stop you?</h1>
      <p>Before an AI agent can act on a user's Gmail, Slack or Salesforce, you need an OAuth app registered with that provider, and often its approval. Tell us the app and what you're building; get the effort, the wait, the blockers, and what an agent can do for you.</p>
      <form class="search" id="search" autocomplete="off">
        <input id="q" name="q" placeholder="App name or website, e.g. Gmail, calendly.com, Linear" aria-label="App name or website" />
        <button class="btn primary big" type="submit">Look up</button>
      </form>
      <div class="suggest" id="suggest"></div>
      ${useCaseForm(uc)}
      <p class="audience-note">Built for developers shipping a <b>hosted AI agent to other people's accounts</b>: that's where approval waits and hidden blockers bite.</p>
    </section>

    <div class="spectrum">
      <div class="bands">
        ${byDiff.map(({ d, apps }) => `
          <div class="band">
            <h4>${diffPill(d)}</h4>
            <p>${esc(DIFF[d].blurb)}</p>
            ${apps.map((a) => `<a href="#/guide/${esc(a.id)}">${esc(a.app)}</a>`).join("") || `<p>—</p>`}
          </div>`).join("")}
      </div>
      <p class="spectrum-note">Placed by the most common agent use case for external users. Open a guide and change your answers to see the timeline move.</p>
    </div>

    <div class="section-title"><h2>Guide library</h2><span>${index.length} curated guides · sources checked · live probes</span></div>
    <div class="grid">${index.map(card).join("")}</div>

    ${rec.length ? `
      <div class="section-title"><h2>Your recent live guides</h2><span>stored in this browser</span></div>
      <div class="grid">${rec.map((r) => `
        <a class="card" href="#${esc(r.hash)}">
          <div class="row"><h3>${esc(r.app)}</h3>${diffPill(r.difficulty)}</div>
          <div class="headline">${esc(r.headline)}</div>
          <div class="sub">${pill("badge-live", "Live agent")} ${esc(r.date)}</div>
        </a>`).join("")}</div>` : ""}

    <div id="examples"></div>

    <div class="section-title"><h2>Stuck already?</h2></div>
    <a class="card blocker-card" href="#/blocker"><h3>🧯 Blocker mode</h3><div class="headline">Paste a rejection email or an OAuth error. Get the likely cause, the next step, and a reply draft.</div></a>

    <div class="section-title"><h2>How to read a guide</h2></div>
    <div class="howto">
      <div><b>Two clocks</b>Time to <i>your</i> first working connection is usually minutes. Time until <i>any</i> user can connect includes provider review, which is where launches slip.</div>
      <div><b>Who does what</b>🤖 agent can do · 🤝 agent drafts, you submit · 👤 you must do · ⏳ provider decides. Agents can't log into consoles, verify a business, or pay.</div>
      <div><b>Evidence on every step</b>${pill("k-tested", "Tested")} ${pill("k-docs", "Official")} ${pill("k-community", "Community report")} ${pill("k-inferred", "Inferred")} ${pill("k-unknown", "Unknown")}, each with the date checked. Quotes are checked against the source page by code.</div>
    </div>`;

  bindUseCaseForm($app);
  const input = document.getElementById("q");
  const sug = document.getElementById("suggest");
  const describe = (q) => {
    const { exact, close } = matchLibrary(index, q);
    if (exact) return `In the library: <a href="#/guide/${esc(exact.id)}">${esc(exact.app)}</a>`;
    if (close.length) return `Did you mean ${close.map((g) => `<a href="#/guide/${esc(g.id)}">${esc(g.app)}</a>`).join(", ")}?`;
    return `Not in the library yet. Press <b>Look up</b> to have an agent research it live.`;
  };
  input.addEventListener("input", () => { const q = input.value.trim(); sug.innerHTML = q ? describe(q) : ""; });
  document.getElementById("search").addEventListener("submit", (e) => {
    e.preventDefault();
    const capEl = document.getElementById("uc-cap");
    if (capEl) useCase.set({ capability: capEl.value.trim() });
    const q = input.value.trim();
    if (!q) return input.focus();
    const { exact, close } = matchLibrary(index, q);
    if (exact || close.length === 1) return (location.hash = `#/guide/${(exact || close[0]).id}`);
    sug.innerHTML = `
      ${close.length ? `<div>Did you mean ${close.map((g) => `<a href="#/guide/${esc(g.id)}">${esc(g.app)}</a>`).join(", ")}?</div>` : ""}
      <div class="gen">
        <div><b>Research “${esc(q)}” live</b><br><span class="sub">An agent finds the official docs, probes the OAuth endpoints, checks every cited page and writes a shareable guide for your use case. About 2–4 minutes.</span></div>
        <button class="btn primary" id="gen">Research it live</button>
      </div>`;
    document.getElementById("gen").onclick = () => { state.run = { query: q, started: false }; location.hash = `#/live/${encodeURIComponent(q)}`; };
  });
  input.focus();
}

function card(g) {
  return `
    <a class="card" href="#/guide/${esc(g.id)}">
      <div class="row"><h3>${esc(g.app)}</h3>${diffPill(g.difficulty)}</div>
      <div class="sub">${esc(g.provider)} · ${esc(g.category)}</div>
      <div class="headline">${esc(g.headline)}</div>
      <div class="times">
        <div><span>Your first connection</span><b>${lead(g.time_to_first_connection)}</b></div>
        <div><span>Any user</span><b>${lead(g.time_to_production)}</b></div>
      </div>
    </a>`;
}

// ---------- guide ----------
function progressKey(g) { return `ogn:progress:${g.id}:${g.meta?.generated_at || ""}`; }

// Pick the use case that matches the developer's answers.
function pickUseCase(g, uc, explicitId) {
  const list = g.use_cases || [];
  if (!list.length) return null;
  if (explicitId) return list.find((u) => u.id === explicitId) || null;
  const words = (uc.capability || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
  // With no capability typed, lean to the use case the library verdict describes,
  // so the guide opens on the same difficulty as its library card.
  const score = (u) => {
    const hay = `${u.label} ${u.capability} ${u.scopes.join(" ")}`.toLowerCase();
    return words.filter((w) => hay.includes(w)).length * 2 + (u.audience === uc.audience ? 3 : 0) + (u.verdict.difficulty === g.verdict.difficulty ? 1 : 0);
  };
  return [...list].sort((a, b) => score(b) - score(a))[0];
}

function renderGuide(g, { source, hash, params } = {}) {
  state.current = g;
  document.title = `${g.app} OAuth app setup · OAuth Guide Navigator`;
  const uc = useCase.get();
  if (params?.get("aud")) uc.audience = params.get("aud");
  if (params?.get("cb")) uc.callback = params.get("cb");
  const selected = pickUseCase(g, uc, params?.get("uc"));
  const v = selected ? { ...g.verdict, ...selected.verdict } : g.verdict;
  const ev = Object.fromEntries((g.evidence || []).map((e) => [e.id, e]));
  const steps = g.phases.flatMap((p, pi) => p.steps.map((s, si) => ({ ...s, key: `${pi}.${si}`, phase: p.name })));
  const done = new Set(store.get(progressKey(g), []));
  const kinds = (g.evidence || []).reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {});
  const quotes = (g.evidence || []).filter((e) => e.quote_check === "found").length;
  const live = g.meta?.generated_by === "live-agent";
  const callbackRule = uc.callback === "localhost" ? g.callback?.localhost : g.callback?.hosted;

  const evChips = (ids) =>
    (ids || []).length
      ? ids.map((id) => ev[id] ? `<button class="pill evchip k-${esc(ev[id].kind)}" data-ev="${esc(id)}" title="${esc(ev[id].title)}">${esc(KIND[ev[id].kind]?.label || ev[id].kind)} · ${esc(id)}</button>` : "").join("")
      : `<span class="unsupported">No source cited</span>`;
  const section = (id, title, body, { open = false, count = "" } = {}) =>
    `<details class="box sec" id="${id}" ${open ? "open" : ""}><summary><h2>${title}${count !== "" ? ` <span class="count">${count}</span>` : ""}</h2></summary><div class="sec-body">${body}</div></details>`;

  const ucBar = g.use_cases?.length
    ? `<div class="ucbar">
        <div class="ucbar-head"><b>Your use case</b> <span class="sub">The verdict below follows your choice.</span>
          <button class="btn small" id="cmp">${params?.get("compare") ? "Hide comparison" : "Compare all use cases"}</button></div>
        <div class="chips">${g.use_cases.map((u) => `<button class="ucchip ${selected?.id === u.id ? "on" : ""}" data-uc="${esc(u.id)}">${esc(u.label)} <span class="aud">${u.audience === "own_org" ? "own org" : "external"}</span> ${diffPill(u.verdict.difficulty)}</button>`).join("")}</div>
        ${selected ? `<div class="what-changes"><b>${esc(selected.capability)}.</b> ${esc(selected.what_changes)} ${evChips(selected.evidence)}${selected.scopes?.length ? `<div class="sub">Scopes: ${selected.scopes.map((s) => `<code>${esc(s)}</code>`).join(" ")}</div>` : ""}</div>` : ""}
        <div id="cmpwrap">${params?.get("compare") ? compareTable(g, selected) : ""}</div>
      </div>`
    : `<div class="ucbar"><span class="sub">This guide covers one main path. ${live ? "" : "Use-case variants aren't available for it yet."}</span></div>`;

  const sharedPack = (g.artifacts || []).map((a, i) => ({ ...a, i }));
  $app.innerHTML = `
    <div class="crumbs"><a href="#/">Library</a> › ${esc(g.app)}</div>
    <div class="g-head">
      <div>
        <h1>${esc(g.app)} OAuth app setup</h1>
        <div class="tags">
          ${diffPill(v.difficulty)}
          ${live ? pill("badge-live", "Live agent guide") : pill("badge-lib", "Curated library guide")}
          ${pill("o-you", `Confidence: ${esc(g.confidence)}`)}
          ${pill("o-you", `Checked ${esc(g.meta?.generated_at || "")}`)}
        </div>
      </div>
      <div class="actions">
        <button class="btn small" id="share">🔗 Share</button>
        <button class="btn small" id="md">Markdown</button>
        <button class="btn small" id="dl">.md</button>
        <button class="btn small" onclick="window.print()">Print</button>
      </div>
    </div>

    ${ucBar}

    <div class="verdict">
      <div class="headline">${diffPill(v.difficulty)} ${selected && selected.verdict.difficulty !== g.verdict.difficulty ? `${esc(selected.label)}: ${esc(selected.capability)}. <span class="sub">(The library headline, for the most common use case: ${esc(g.verdict.headline)})</span>` : esc(g.verdict.headline)}</div>
      <div class="tiles">
        <div class="tile"><div class="lab">Your first connection</div><div class="val">${tileVal(v.time_to_first_connection)}</div></div>
        <div class="tile"><div class="lab">Any user can connect</div><div class="val">${tileVal(v.time_to_production)}</div></div>
        <div class="tile"><div class="lab">Your active hours</div><div class="val">${tileVal(g.verdict.hands_on_effort)}</div></div>
        <div class="tile"><div class="lab">Provider wait</div><div class="val">${tileVal(v.approval_wait)}</div></div>
        <div class="tile"><div class="lab">Cost</div><div class="val">${tileVal(v.cost)}</div></div>
      </div>
      <div class="decided"><b>Biggest blocker:</b> ${esc(v.biggest_blocker || g.verdict.biggest_blocker || g.verdict.decided_by)}<br><b>What decides it:</b> ${esc(g.verdict.decided_by)}</div>
    </div>

    <div class="nextbox" id="nextbox"></div>

    <div class="quick">
      ${callbackRule ? `<div><b>Your callback (${esc(CB[uc.callback])}):</b> ${esc(callbackRule)}</div>` : ""}
      <div><b>Start today?</b> ${esc(g.own_app.managed_option)}</div>
      <div><b>Open questions:</b> <a href="#uncertain" data-jump>${g.uncertainties?.length || 0} things we couldn't verify</a>${g.provider_questions?.length ? ` · <a href="#askprov" data-jump>${g.provider_questions.length} question(s) to ask the provider</a>` : ""}</div>
    </div>

    <p class="summary">${esc(g.summary)}</p>
    ${live ? `<div class="note">Generated live by an agent and not reviewed by a person. ${esc(g.meta.verification)}</div>` : g.meta?.verification ? `<details class="note info"><summary><b>How this guide was checked</b></summary>${esc(g.meta.verification)}</details>` : ""}

    <div class="layout">
      <div>
        ${section("steps", "Your path", `
          ${g.prerequisites?.length ? `<p class="mini-h">Have these ready</p><ul class="clean">${g.prerequisites.map((p) => `<li><b>${esc(p.item)}</b> — ${esc(p.why)}</li>`).join("")}</ul>` : ""}
          <div class="legend">${Object.values(OWNER).map((o) => `<span>${o.icon} ${o.label}</span>`).join("")}</div>
          ${g.phases.map((p, pi) => `
            <div class="phase">
              <div class="phase-head"><h3>${pi + 1}. ${esc(p.name)}</h3><span class="meta">${esc(p.duration)}</span></div>
              ${p.gate ? `<div class="gate">→ ${esc(p.gate)}</div>` : ""}
              ${p.steps.map((s, si) => {
                const key = `${pi}.${si}`;
                const o = OWNER[s.owner] || OWNER.you;
                return `
                <div class="step ${done.has(key) ? "done" : ""} ${s.owner === "provider" ? "prov" : ""}" data-key="${key}">
                  <input type="checkbox" ${done.has(key) ? "checked" : ""} aria-label="Mark done: ${esc(s.title)}" />
                  <div>
                    <div class="st-title">${esc(s.title)} ${pill(`o-${s.owner}`, `${o.icon} ${esc(o.label)}`)}</div>
                    <div class="st-detail">${esc(s.detail)}</div>
                    <div class="st-foot">${safeUrl(s.link) ? link(s.link, "Open ↗") + " · " : ""}${evChips(s.evidence)}</div>
                  </div>
                </div>`;
              }).join("")}
            </div>`).join("")}`, { open: true, count: `${steps.length} steps` })}

        ${g.gotchas?.length ? section("gotchas", "Requirements and nuances",
          g.gotchas.map((x) => `<div class="gotcha ${esc(x.severity)}"><b>${pill(x.severity === "blocker" ? "d-very_hard" : x.severity === "warning" ? "d-moderate" : "k-docs", esc(x.severity))} ${esc(x.title)}</b><p>${esc(x.detail)}</p><div class="st-foot">${evChips(x.evidence)}</div></div>`).join(""),
          { open: true, count: g.gotchas.filter((x) => x.severity === "blocker").length ? `${g.gotchas.filter((x) => x.severity === "blocker").length} blocker(s)` : g.gotchas.length }) : ""}

        ${section("review", "Review and approval", `
          <dl class="kv">
            <dt>When it's required</dt><dd>${esc(g.review.required)}</dd>
            <dt>Process</dt><dd>${esc(g.review.process)}</dd>
            <dt>Typical wait</dt><dd>${esc(g.review.typical_wait)}</dd>
          </dl>
          ${g.review.reviewers_check?.length ? `<p class="mini-h">What reviewers check</p><ul class="clean">${g.review.reviewers_check.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
          ${g.limits_before_approval?.length ? `<p class="mini-h">Limits until you're approved</p><ul class="clean">${g.limits_before_approval.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`)}

        ${g.scopes?.length ? section("scopes", "Scopes and what they trigger", `
          <table><thead><tr><th>Scope</th><th>Why an agent needs it</th><th>Tier</th></tr></thead><tbody>
            ${g.scopes.map((s) => `<tr><td><code>${esc(s.scope)}</code></td><td>${esc(s.purpose)}${s.note ? `<div class="sub">${esc(s.note)}</div>` : ""}</td><td>${pill(s.tier === "basic" ? "d-easy" : s.tier === "sensitive" || s.tier === "paid" ? "d-moderate" : "d-very_hard", esc(TIER[s.tier] || s.tier))}</td></tr>`).join("")}
          </tbody></table>`, { count: g.scopes.length }) : ""}

        ${sharedPack.length ? section("artifacts", "Submission pack and ready-to-use files",
          sharedPack.map((a) => `<div class="artifact"><div class="bar"><span>${esc(a.name)}</span><button class="btn small" data-art="${a.i}">Copy</button></div><pre><code>${esc(a.content)}</code></pre></div>`).join(""),
          { count: sharedPack.length }) : ""}

        ${section("trouble", "If you get stuck", `
          ${(g.troubleshooting || []).map((t) => `<details class="trouble"><summary>${esc(t.symptom)}</summary><p><b>Cause:</b> ${esc(t.cause)}</p><p><b>Fix:</b> ${esc(t.fix)}</p></details>`).join("")}
          <a class="btn" href="#/blocker?app=${encodeURIComponent(g.id)}">🧯 Paste your error or rejection email</a>`, { count: g.troubleshooting?.length || "" })}

        ${section("handoff", "What an agent can do vs. what you must do", `
          <div class="handoff">
            <div><h3>🤖 Agent can do</h3><ul class="clean">${g.handoff.agent_can.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
            <div><h3>👤 You must do</h3><ul class="clean">${g.handoff.you_must.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          </div>
          <p class="mini-h">Ship now, switch later</p><p class="sub">${esc(g.own_app.when_you_need_your_own)}</p>`)}

        ${g.provider_questions?.length ? section("askprov", "Questions to ask the provider", `
          <p class="sub">No public source answers these. Ask instead of guessing.</p>
          ${g.provider_questions.map((q) => `<div class="gotcha info"><b>“${esc(q.question)}”</b><p>${esc(q.why)}${q.contact ? ` · Send to: ${safeUrl(q.contact) ? link(q.contact) : esc(q.contact)}` : ""}</p></div>`).join("")}`, { count: g.provider_questions.length }) : ""}

        ${section("config", "OAuth configuration", `
          <dl class="kv">
            <dt>Authorize URL</dt><dd><code>${esc(g.config.authorize_url)}</code></dd>
            <dt>Token URL</dt><dd><code>${esc(g.config.token_url)}</code></dd>
            <dt>Redirect URI rules</dt><dd>${esc(g.config.redirect_uri_rules)}</dd>
            ${g.callback?.localhost ? `<dt>localhost callbacks</dt><dd>${esc(g.callback.localhost)}</dd>` : ""}
            ${g.callback?.hosted ? `<dt>Hosted callbacks</dt><dd>${esc(g.callback.hosted)}</dd>` : ""}
            <dt>PKCE</dt><dd>${esc(g.config.pkce)}</dd>
            <dt>Refresh tokens</dt><dd>${esc(g.config.refresh_tokens)}</dd>
            <dt>Dynamic client registration</dt><dd>${esc(g.config.dynamic_client_registration)}</dd>
          </dl>`)}

        ${section("evidence", "Evidence", `
          <div class="evsum">${Object.keys(KIND).filter((k) => kinds[k]).map((k) => pill(`k-${k}`, `${kinds[k]} ${KIND[k].label.toLowerCase()}`, KIND[k].tip)).join("")} ${quotes ? pill("o-agent", `${quotes} quotes found on source pages`) : ""}</div>
          ${(g.evidence || []).map((e) => `
            <div class="ev" id="ev-${esc(e.id)}">
              <div class="id">${esc(e.id)}</div>
              <div>
                <div class="t">${pill(`k-${esc(e.kind)}`, esc(KIND[e.kind]?.label || e.kind), KIND[e.kind]?.tip)} ${esc(e.title)}</div>
                <div class="f">${esc(e.finding)}</div>
                ${e.quote ? `<blockquote class="q">“${esc(e.quote)}” ${e.quote_check === "found" ? pill("o-agent", "✓ quote found on page") : e.quote_check === "not_found" ? pill("d-very_hard", "✗ quote not found on page") : e.quote_check === "unreadable" ? pill("o-you", "page not machine-readable") : ""}</blockquote>` : ""}
                <div class="u">${link(e.url)} · checked ${esc(e.checked_at)}</div>
              </div>
            </div>`).join("")}`, { count: (g.evidence || []).length })}

        ${g.uncertainties?.length ? section("uncertain", "What we couldn't verify", `<ul class="clean">${g.uncertainties.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`, { count: g.uncertainties.length }) : ""}
      </div>

      <aside class="side">
        <div class="box">
          <h3>Your progress</h3>
          <div class="progress"><i id="bar"></i></div>
          <div class="next" id="next"></div>
        </div>
        <nav class="box toc">
          <h3>On this page</h3>
          <a href="#steps" data-jump>Your path</a>
          ${g.gotchas?.length ? `<a href="#gotchas" data-jump>Requirements and nuances</a>` : ""}
          <a href="#review" data-jump>Review and approval</a>
          ${g.scopes?.length ? `<a href="#scopes" data-jump>Scopes</a>` : ""}
          ${sharedPack.length ? `<a href="#artifacts" data-jump>Submission pack</a>` : ""}
          <a href="#trouble" data-jump>If you get stuck</a>
          <a href="#handoff" data-jump>Agent vs. you</a>
          ${g.provider_questions?.length ? `<a href="#askprov" data-jump>Ask the provider</a>` : ""}
          <a href="#config" data-jump>OAuth configuration</a>
          <a href="#evidence" data-jump>Evidence</a>
          ${g.uncertainties?.length ? `<a href="#uncertain" data-jump>Couldn't verify</a>` : ""}
        </nav>
      </aside>
    </div>`;

  // use-case chips / compare
  const reroute = (patch) => {
    const p = new URLSearchParams(params?.toString() || "");
    for (const [k, val] of Object.entries(patch)) val ? p.set(k, val) : p.delete(k);
    const base = source === "library" ? `#/guide/${g.id}` : `#${hash}`;
    location.hash = `${base}${p.toString() ? "?" + p : ""}`;
  };
  $app.querySelectorAll("[data-uc]").forEach((b) => b.addEventListener("click", () => {
    const u = g.use_cases.find((x) => x.id === b.dataset.uc);
    if (u) useCase.set({ audience: u.audience });
    reroute({ uc: b.dataset.uc });
  }));
  document.getElementById("cmp")?.addEventListener("click", () => reroute({ compare: params?.get("compare") ? "" : "1" }));

  const updateProgress = () => {
    const n = steps.filter((s) => done.has(s.key)).length;
    document.getElementById("bar").style.width = `${steps.length ? (100 * n) / steps.length : 0}%`;
    const nx = steps.find((s) => !done.has(s.key));
    document.getElementById("next").innerHTML = nx ? `${n} of ${steps.length} steps done.` : `All ${steps.length} steps done. 🎉`;
    const box = document.getElementById("nextbox");
    box.innerHTML = nx
      ? `<div class="nb-lab">Next action</div>
         <div class="nb-title">${esc(nx.title)} ${pill(`o-${nx.owner}`, `${OWNER[nx.owner]?.icon || ""} ${esc(OWNER[nx.owner]?.label || "")}`)}</div>
         <div class="nb-detail">${esc(nx.detail)}</div>
         <div class="nb-foot">${safeUrl(nx.link) ? link(nx.link, "Open ↗") : ""} <button class="btn small primary" id="nbdone">Mark done</button> <span class="sub">${n}/${steps.length} · ${esc(nx.phase)}</span></div>`
      : `<div class="nb-lab">Next action</div><div class="nb-title">You've completed every step. 🎉</div>`;
    document.getElementById("nbdone")?.addEventListener("click", () => {
      done.add(nx.key);
      store.set(progressKey(g), [...done]);
      const row = $app.querySelector(`.step[data-key="${nx.key}"]`);
      row?.classList.add("done");
      if (row) row.querySelector("input").checked = true;
      updateProgress();
    });
  };
  updateProgress();
  $app.querySelectorAll(".step input").forEach((cb) =>
    cb.addEventListener("change", () => {
      const row = cb.closest(".step");
      cb.checked ? done.add(row.dataset.key) : done.delete(row.dataset.key);
      row.classList.toggle("done", cb.checked);
      store.set(progressKey(g), [...done]);
      updateProgress();
    }),
  );

  const shareUrl = async () => {
    const p = new URLSearchParams();
    if (selected) p.set("uc", selected.id);
    p.set("cb", uc.callback);
    const q = `?${p}`;
    if (source === "library") return `${location.origin}/#/guide/${g.id}${q}`;
    return `${location.origin}/#${hash || "/g/" + (await encodeGuide(g))}${q}`;
  };
  document.getElementById("share").onclick = async () => copy(await shareUrl(), "Share link copied");
  document.getElementById("md").onclick = async () => copy(toMarkdown(g, await shareUrl(), selected), "Markdown copied");
  document.getElementById("dl").onclick = async () => {
    const blob = new Blob([toMarkdown(g, await shareUrl(), selected)], { type: "text/markdown" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${g.id}-oauth-setup.md` });
    a.click();
    URL.revokeObjectURL(a.href);
  };
}

function compareTable(g, selected) {
  const rows = [
    ["Who connects", (u) => (u.audience === "own_org" ? "Only your own org" : "External users")],
    ["Difficulty", (u) => diffPill(u.verdict.difficulty)],
    ["Your first connection", (u) => lead(u.verdict.time_to_first_connection)],
    ["Any user can connect", (u) => lead(u.verdict.time_to_production)],
    ["Provider wait", (u) => lead(u.verdict.approval_wait)],
    ["Cost", (u) => lead(u.verdict.cost)],
    ["Biggest blocker", (u) => esc(u.verdict.biggest_blocker)],
    ["Scopes", (u) => u.scopes.map((s) => `<code>${esc(s)}</code>`).join(" ")],
  ];
  return `<div class="cmp-scroll"><table class="cmp"><thead><tr><th></th>${g.use_cases.map((u) => `<th class="${selected?.id === u.id ? "sel" : ""}">${esc(u.label)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([lab, f]) => `<tr><th>${lab}</th>${g.use_cases.map((u) => `<td class="${selected?.id === u.id ? "sel" : ""}">${f(u)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function toMarkdown(g, url, selected) {
  const ev = Object.fromEntries((g.evidence || []).map((e) => [e.id, e]));
  const refs = (ids) => (ids || []).map((id) => (ev[id] ? `[${id}]` : "")).join("") || "[no source]";
  const v = selected ? { ...g.verdict, ...selected.verdict } : g.verdict;
  const L = [];
  L.push(`# ${g.app} OAuth app setup${selected ? ` — ${selected.label}` : ""}`, "", `**Difficulty:** ${DIFF[v.difficulty]?.label} · **Confidence:** ${g.confidence} · checked ${g.meta?.generated_at}${g.meta?.generated_by === "live-agent" ? " · generated live by an agent, not human-reviewed" : ""}`, "", g.summary, "");
  L.push(`| Your first connection | Any user can connect | Your active hours | Provider wait | Cost |`, `|---|---|---|---|---|`, `| ${v.time_to_first_connection} | ${v.time_to_production} | ${g.verdict.hands_on_effort} | ${v.approval_wait} | ${v.cost} |`, "");
  L.push(`**Biggest blocker:** ${v.biggest_blocker || g.verdict.decided_by}`, "", `**What decides it:** ${g.verdict.decided_by}`, "", `**Start today?** ${g.own_app.managed_option}`, "", `**Ship now, switch later:** ${g.own_app.when_you_need_your_own}`, "");
  if (g.use_cases?.length) L.push("## Use cases", "| Use case | Who | Difficulty | Any user can connect | Provider wait |", "|---|---|---|---|---|", ...g.use_cases.map((u) => `| ${u.label} | ${u.audience === "own_org" ? "own org" : "external"} | ${DIFF[u.verdict.difficulty]?.label} | ${u.verdict.time_to_production} | ${u.verdict.approval_wait} |`), "");
  if (g.prerequisites?.length) L.push("## Have these ready", ...g.prerequisites.map((p) => `- **${p.item}** — ${p.why}`), "");
  L.push("## Steps");
  g.phases.forEach((p, i) => {
    L.push("", `### ${i + 1}. ${p.name} (${p.duration})`, p.gate ? `_Unlocks: ${p.gate}_` : "", "");
    p.steps.forEach((s) => L.push(`- [ ] **${s.title}** (${OWNER[s.owner]?.label || s.owner}) — ${s.detail}${s.link ? ` ${s.link}` : ""} ${refs(s.evidence)}`));
  });
  if (g.gotchas?.length) L.push("", "## Requirements and nuances", ...g.gotchas.map((x) => `- **${x.severity.toUpperCase()}: ${x.title}** — ${x.detail} ${refs(x.evidence)}`));
  L.push("", "## Review and approval", `- **When required:** ${g.review.required}`, `- **Process:** ${g.review.process}`, `- **Typical wait:** ${g.review.typical_wait}`);
  if (g.limits_before_approval?.length) L.push("", "**Limits until approved:**", ...g.limits_before_approval.map((x) => `- ${x}`));
  if (g.scopes?.length) L.push("", "## Scopes", "| Scope | Purpose | Tier |", "|---|---|---|", ...g.scopes.map((s) => `| \`${s.scope}\` | ${s.purpose} | ${TIER[s.tier] || s.tier} |`));
  if (g.callback?.hosted || g.callback?.localhost) L.push("", "## Callback URLs", `- **localhost:** ${g.callback.localhost}`, `- **Hosted:** ${g.callback.hosted}`);
  if (g.troubleshooting?.length) L.push("", "## If you get stuck", ...g.troubleshooting.map((t) => `- **${t.symptom}** — Cause: ${t.cause} Fix: ${t.fix}`));
  if (g.provider_questions?.length) L.push("", "## Questions to ask the provider", ...g.provider_questions.map((q) => `- “${q.question}” — ${q.why}${q.contact ? ` (${q.contact})` : ""}`));
  L.push("", "## Agent vs. you", "**Agent can do:**", ...g.handoff.agent_can.map((x) => `- ${x}`), "", "**You must do:**", ...g.handoff.you_must.map((x) => `- ${x}`));
  for (const a of g.artifacts || []) L.push("", `### ${a.name}`, "```" + (a.language || ""), a.content, "```");
  L.push("", "## Evidence", ...(g.evidence || []).map((e) => `- [${e.id}] (${KIND[e.kind]?.label || e.kind}) ${e.title} — ${e.finding}${e.quote ? ` Quote: “${e.quote}”${e.quote_check === "found" ? " (found on page)" : ""}` : ""} ${e.url} (checked ${e.checked_at})`));
  if (g.uncertainties?.length) L.push("", "## Not verified", ...g.uncertainties.map((x) => `- ${x}`));
  L.push("", `---`, `Guide: ${url}`);
  return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
}

// ---------- NDJSON streaming helper ----------
async function streamNdjson(url, body, onEvent) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || `HTTP ${res.status}`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev.type !== "ping") onEvent(ev);
    }
  }
}

// ---------- live generation ----------
const ICON = { status: "•", search: "🔎", search_result: "↳", fetch: "📄", probe: "🧪", probe_result: "✓", note: "💭", error: "⚠️", resolve: "🧭" };

function renderLive(query) {
  document.title = `Researching ${query} · OAuth Guide Navigator`;
  const startedInApp = state.run?.query === query && !state.run.started;
  const uc = useCase.get();
  $app.innerHTML = `
    <div class="crumbs"><a href="#/">Library</a> › Live research</div>
    <div class="live">
      <div class="live-head">
        <div><h1>Researching “${esc(query)}”</h1>
          <div class="sub">For: ${esc(uc.capability || "a typical agent integration")} · ${esc(AUD[uc.audience])} · ${esc(CB[uc.callback])}</div></div>
        <div><span class="timer" id="timer"></span> <button class="btn" id="startbtn" ${startedInApp ? "hidden" : ""}>Start research</button></div>
      </div>
      ${startedInApp ? "" : `<div class="live-uc">${useCaseForm(uc, { compact: true })}</div>`}
      <div id="clarify"></div>
      <ul class="log" id="log"></ul>
    </div>`;
  if (!startedInApp) bindUseCaseForm($app);
  const log = document.getElementById("log");
  const add = (type, text, t0) => {
    const li = document.createElement("li");
    li.className = `lg-${type === "error" ? "err" : type}`;
    const s = Math.round((Date.now() - t0) / 1000);
    li.innerHTML = `<span class="ic">${ICON[type] || "•"}</span><span class="tx">${esc(text)}</span><span class="ts">${s}s</span>`;
    log.append(li);
    log.scrollTop = log.scrollHeight;
  };
  const go = () => {
    const capEl = document.getElementById("uc-cap");
    if (capEl) useCase.set({ capability: capEl.value.trim() });
    document.getElementById("startbtn").hidden = true;
    document.querySelector(".live-uc")?.remove();
    state.run = { query, started: true };
    runLive(query, add);
  };
  if (startedInApp) go();
  else document.getElementById("startbtn").onclick = go;
}

const liveCache = {
  key: (q, uc) => `ogn:live:${norm(q)}:${norm(uc.capability)}:${uc.audience}`,
  get(q, uc) { const e = store.get(this.key(q, uc), null); return e && Date.now() - e.t < 7 * 864e5 ? e.hash : null; },
  set(q, uc, hash) { store.set(this.key(q, uc), { t: Date.now(), hash }); },
};

async function runLive(query, add, { confirmed = "" } = {}) {
  const uc = useCase.get();
  const t0 = Date.now();
  const cached = !confirmed && liveCache.get(query, uc);
  if (cached) {
    add("status", "You researched this app for the same use case in the last 7 days; opening that guide instead of spending quota.", t0);
    return setTimeout(() => (location.hash = `#${cached}`), 900);
  }
  const timer = document.getElementById("timer");
  const tick = setInterval(() => { if (timer) timer.innerHTML = `<span class="spinner"></span> ${Math.round((Date.now() - t0) / 1000)}s`; }, 500);
  add("status", "Contacting the research agent…", t0);
  try {
    let guide = null;
    let stop = false;
    await streamNdjson("/api/generate", { app: query, confirmed, use_case: uc }, (ev) => {
      if (ev.type === "guide") guide = ev.guide;
      else if (ev.type === "error") throw new Error(ev.message);
      else if (ev.type === "clarify") { stop = true; showClarify(query, ev, add); }
      else if (ev.type === "not_oauth") { stop = true; showNotOauth(query, ev); }
      else add(ev.type, ev.label, t0);
    });
    clearInterval(tick);
    if (stop) { if (timer) timer.textContent = ""; return; }
    if (!guide) throw new Error("The connection closed before the guide was finished.");
    add("status", "Guide ready.", t0);
    const hash = `/g/${await encodeGuide(guide)}`;
    liveCache.set(query, uc, hash);
    recent.add({ key: hash.slice(0, 80), hash, app: guide.app, difficulty: guide.verdict.difficulty, headline: guide.verdict.headline, date: guide.meta?.generated_at });
    location.hash = `#${hash}`;
  } catch (e) {
    add("error", e.message || String(e), t0);
    if (timer) timer.textContent = "Stopped";
  } finally {
    clearInterval(tick);
  }
}

function showClarify(query, ev, add) {
  const box = document.getElementById("clarify");
  box.innerHTML = `
    <div class="clarify">
      <b>Which “${esc(query)}” do you mean?</b> <span class="sub">${esc(ev.reason || "Several apps match this name.")}</span>
      <div class="chips">${(ev.candidates || []).map((c, i) => `<button class="ucchip" data-ci="${i}">${esc(c.name)} <span class="aud">${esc((c.website || "").replace(/^https?:\/\//, ""))}</span></button>`).join("")}</div>
    </div>`;
  box.querySelectorAll("[data-ci]").forEach((b) => b.addEventListener("click", () => {
    const c = ev.candidates[Number(b.dataset.ci)];
    box.innerHTML = "";
    runLive(query, add, { confirmed: `${c.name} (${c.website})` });
  }));
}

function showNotOauth(query, ev) {
  document.getElementById("clarify").innerHTML = `
    <div class="clarify notoauth">
      <h2>${esc(ev.app || query)} doesn't need an OAuth app</h2>
      <p><b>How it authenticates:</b> ${esc(ev.auth_method || "Unknown")}</p>
      <p>${esc(ev.explanation || "")}</p>
      ${ev.next_step ? `<p><b>What to do instead:</b> ${esc(ev.next_step)}</p>` : ""}
      ${safeUrl(ev.docs_url) ? `<p>${link(ev.docs_url, "Provider's auth docs ↗")}</p>` : ""}
      <p class="sub">Based on a quick check of the provider's docs; confidence ${esc(ev.confidence || "low")}. If you think this is wrong, search for the app's exact name or website.</p>
    </div>`;
}

// ---------- blocker mode ----------
async function renderBlocker(params) {
  document.title = "Blocker mode · OAuth Guide Navigator";
  const index = await loadIndex();
  const pre = params?.get("app") || "";
  $app.innerHTML = `
    <div class="crumbs"><a href="#/">Library</a> › Blocker mode</div>
    <div class="box">
      <h1 style="font-size:1.5rem">🧯 Blocker mode</h1>
      <p class="sub">Paste a rejection email from the provider's review team, or the OAuth error you see. You'll get the likely cause, the one next step, and a reply draft. Don't paste secrets (client secrets, tokens).</p>
      <form id="bform" class="bform">
        <label>App
          <input id="bapp" list="bapps" value="${esc(index.find((g) => g.id === pre)?.app || pre)}" placeholder="e.g. Gmail" required />
          <datalist id="bapps">${index.map((g) => `<option value="${esc(g.app)}">`).join("")}</datalist>
        </label>
        <label>Rejection email or error message
          <textarea id="btext" rows="9" maxlength="6000" required placeholder="e.g. Error 400: redirect_uri_mismatch … or the email from the provider's review team"></textarea>
        </label>
        <button class="btn primary big" type="submit">Get the next step</button>
      </form>
      <div id="bout"></div>
    </div>`;
  document.getElementById("bform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const app = document.getElementById("bapp").value.trim();
    const text = document.getElementById("btext").value.trim();
    const out = document.getElementById("bout");
    const lib = matchLibrary(index, app);
    const libId = lib.exact?.id || (lib.close.length === 1 ? lib.close[0].id : "");
    out.innerHTML = `<p><span class="spinner"></span> Reading your message${libId ? ` against our ${esc(lib.exact?.app || lib.close[0].app)} guide` : ""}…</p>`;
    try {
      const r = await fetch("/api/blocker", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app, guide_id: libId, text }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      out.innerHTML = `
        <div class="verdict" style="margin-top:1rem">
          <div class="headline">${pill(j.severity === "blocking" ? "d-very_hard" : j.severity === "informational" ? "d-easy" : "d-moderate", esc(String(j.kind || "diagnosis").replace(/_/g, " ")))} ${esc(j.summary)}</div>
          <div class="decided"><b>Likely cause:</b> ${esc(j.likely_cause)}</div>
          <div class="nextbox" style="margin:0;border-radius:0"><div class="nb-lab">Next step</div><div class="nb-title">${esc(j.next_step)}</div>${j.then?.length ? `<ol class="clean">${j.then.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}</div>
          ${j.matched_guide_item ? `<div class="decided"><b>From our guide:</b> ${esc(j.matched_guide_item)}</div>` : ""}
        </div>
        ${j.reply_draft ? `<div class="artifact reply"><div class="bar"><span>Reply draft</span><button class="btn small" id="cpreply">Copy</button></div><pre><code>${esc(j.reply_draft)}</code></pre></div>` : ""}
        <p class="sub">Confidence: ${esc(j.confidence)}. ${esc(j.caveat || "")} ${libId ? `<a href="#/guide/${esc(libId)}">Open the full guide</a>.` : ""}</p>`;
      document.getElementById("cpreply")?.addEventListener("click", () => copy(j.reply_draft, "Reply copied"));
    } catch (err) {
      out.innerHTML = `<p class="unsupported">${esc(err.message)}</p>`;
    }
  });
}

// ---------- method page ----------
async function renderMethod() {
  document.title = "How we know · OAuth Guide Navigator";
  const md = await fetch("/docs/method.md").then((r) => r.text()).catch(() => "# Method\nNot found.");
  $app.innerHTML = `<article class="prose">${miniMarkdown(md)}</article>`;
}
function miniMarkdown(md) {
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\(([^)\s]+\.(?:md|json|js))\)/g, "<code>$1</code>");
  const out = [];
  let list = null;
  let table = null;
  const flushTable = () => {
    if (!table) return;
    const [head, , ...body] = table;
    const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    out.push(`<table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    table = null;
  };
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*\|.*\|\s*$/.test(line)) { (table ||= []).push(line.trim()); continue; }
    flushTable();
    const m = line.match(/^(#{1,3}) (.*)/);
    const li = line.match(/^\s*(?:[-*]|\d+\.) (.*)/);
    if (!li && list) { out.push(`</${list}>`); list = null; }
    if (m) out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    else if (li) { if (!list) { out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(li[1])}</li>`); }
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  flushTable();
  if (list) out.push(`</${list}>`);
  return out.join("\n");
}

route();
