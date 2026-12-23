// OAuth Guide Navigator — vanilla JS single-page app.
const $app = document.getElementById("app");
const state = { index: null, guides: {}, run: null };

const DIFF = {
  easy: { label: "Easy", blurb: "Self-serve. Production-ready the same day." },
  moderate: { label: "Moderate", blurb: "Self-serve with extra setup, or a light review." },
  hard: { label: "Hard", blurb: "Review or partner approval for the scopes most agents need." },
  very_hard: { label: "Very hard", blurb: "Formal review plus business or security verification. Weeks." },
};
const KIND = {
  tested: { label: "Tested", tip: "We ran a live check against the provider" },
  docs: { label: "Docs", tip: "Official provider documentation" },
  community: { label: "Community", tip: "Forum, blog or third-party source" },
  inferred: { label: "Inferred", tip: "Reasoning without a direct source" },
};
const OWNER = {
  agent: { label: "Agent can do", icon: "🤖" },
  you: { label: "You", icon: "👤" },
  shared: { label: "Agent drafts, you submit", icon: "🤝" },
};
const TIER = { basic: "Self-serve", sensitive: "Needs review", restricted: "Review + security assessment", approval_required: "Application / partner", paid: "Paid plan" };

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
const norm = (s) => String(s || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").replace(/\.(com|io|so|dev|ai|co|app|net|org)$/, "").replace(/[^a-z0-9]+/g, "");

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
async function loadGuide(id) {
  if (!state.guides[id]) {
    const r = await fetch(`/guides/${encodeURIComponent(id)}.json`);
    if (!r.ok) throw new Error("not found");
    state.guides[id] = await r.json();
  }
  return state.guides[id];
}
const recent = {
  list: () => { try { return JSON.parse(localStorage.getItem("ogn:recent") || "[]"); } catch { return []; } },
  add(entry) {
    const l = recent.list().filter((e) => e.hash !== entry.hash).slice(0, 7);
    localStorage.setItem("ogn:recent", JSON.stringify([entry, ...l]));
  },
};

// ---------- router ----------
async function route() {
  const h = location.hash.replace(/^#/, "") || "/";
  window.scrollTo(0, 0);
  try {
    if (h === "/" || h === "") return renderHome();
    if (h === "/method") return renderMethod();
    if (h.startsWith("/guide/")) return renderGuide(await loadGuide(decodeURIComponent(h.slice(7))), { source: "library" });
    if (h.startsWith("/g/")) return renderGuide(await decodeGuide(h.slice(3)), { source: "shared", hash: h });
    if (h.startsWith("/live/")) return renderLive(decodeURIComponent(h.slice(6)));
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="box"><h2>Couldn't open that guide</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Back to library</a></div>`;
    return;
  }
  renderHome();
}
window.addEventListener("hashchange", route);

// One delegated handler for guide pages: evidence chips, in-page jumps, artifact copy.
$app.addEventListener("click", (e) => {
  const g = state.current;
  const chip = e.target.closest("[data-ev]");
  const jump = e.target.closest("[data-jump]");
  const art = e.target.closest("[data-art]");
  if (chip) {
    const el = document.getElementById(`ev-${chip.dataset.ev}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("flash");
    setTimeout(() => el?.classList.remove("flash"), 1600);
  } else if (jump) {
    e.preventDefault();
    document.querySelector(jump.getAttribute("href"))?.scrollIntoView({ behavior: "smooth" });
  } else if (art && g) {
    copy(g.artifacts[Number(art.dataset.art)].content, "Artifact copied");
  }
});

// ---------- home ----------
async function renderHome() {
  document.title = "OAuth Guide Navigator";
  const index = await loadIndex();
  const byDiff = Object.keys(DIFF).map((d) => ({ d, apps: index.filter((g) => g.difficulty === d) }));
  const rec = recent.list();
  $app.innerHTML = `
    <section class="hero">
      <h1>How long until your users can connect an app?</h1>
      <p>Before an AI agent can act on a user's Gmail, Slack or Salesforce, you need an OAuth app registered with that provider, and sometimes their approval. Look up an app to see the effort, the wait, what can block you, and what an agent can do for you.</p>
      <form class="search" id="search" autocomplete="off">
        <input id="q" name="q" placeholder="App name or website, e.g. Gmail, calendly.com, Linear" aria-label="App name or website" />
        <button class="btn primary big" type="submit">Look up</button>
      </form>
      <div class="suggest" id="suggest"></div>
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
    </div>

    <div class="section-title"><h2>Guide library</h2><span>${index.length} curated guides · checked against sources and live probes</span></div>
    <div class="grid">${index.map(card).join("")}</div>

    ${rec.length ? `
      <div class="section-title"><h2>Your recent live guides</h2><span>stored in this browser</span></div>
      <div class="grid">${rec.map((r) => `
        <a class="card" href="#${esc(r.hash)}">
          <div class="row"><h3>${esc(r.app)}</h3>${diffPill(r.difficulty)}</div>
          <div class="headline">${esc(r.headline)}</div>
          <div class="sub">${pill("badge-live", "Live agent")} ${esc(r.date)}</div>
        </a>`).join("")}</div>` : ""}

    <div class="section-title"><h2>How to read a guide</h2></div>
    <div class="howto">
      <div><b>Two clocks</b>Time to <i>your</i> first working connection is usually minutes. Time until <i>any</i> user can connect includes provider review, which is where launches slip.</div>
      <div><b>Who does what</b>Each step is marked 🤖 agent can do, 🤝 agent drafts / you submit, or 👤 you. Agents can't log into consoles, verify a business, or pay.</div>
      <div><b>Evidence on every step</b>${pill("k-tested", "Tested")} we probed it live, ${pill("k-docs", "Docs")} official docs, ${pill("k-community", "Community")} third party, ${pill("k-inferred", "Inferred")} reasoning only.</div>
    </div>`;

  const input = document.getElementById("q");
  const sug = document.getElementById("suggest");
  const matches = (q) => {
    const n = norm(q);
    if (!n) return [];
    return index.filter((g) => [g.id, g.app, g.provider, g.website].some((f) => norm(f).includes(n) || (n.length > 3 && n.includes(norm(f)))));
  };
  input.addEventListener("input", () => {
    const q = input.value.trim();
    const m = matches(q);
    sug.innerHTML = !q ? "" : m.length ? `In the library: ${m.map((g) => `<a href="#/guide/${esc(g.id)}">${esc(g.app)}</a>`).join(", ")}` : `Not in the library yet. Press <b>Look up</b> to have an agent research it live.`;
  });
  document.getElementById("search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return input.focus();
    const m = matches(q);
    const exact = m.find((g) => norm(g.app) === norm(q) || g.id === norm(q) || norm(g.website) === norm(q));
    if (exact || m.length === 1) return (location.hash = `#/guide/${exact?.id || m[0].id}`);
    sug.innerHTML = `
      ${m.length ? `<div>Did you mean ${m.map((g) => `<a href="#/guide/${esc(g.id)}">${esc(g.app)}</a>`).join(", ")}?</div>` : ""}
      <div class="gen">
        <div><b>Generate a guide for “${esc(q)}”</b><br><span class="sub">An agent searches the provider's docs, probes its OAuth endpoints live and writes a shareable guide. Takes 1–4 minutes.</span></div>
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
        <div><span>First connection</span><b>${lead(g.time_to_first_connection)}</b></div>
        <div><span>Any user</span><b>${lead(g.time_to_production)}</b></div>
      </div>
    </a>`;
}

// ---------- guide ----------
function progressKey(g) { return `ogn:progress:${g.id}:${g.meta?.generated_at || ""}`; }
function loadProgress(g) { try { return new Set(JSON.parse(localStorage.getItem(progressKey(g)) || "[]")); } catch { return new Set(); } }

function renderGuide(g, { source, hash } = {}) {
  document.title = `${g.app} OAuth app setup · OAuth Guide Navigator`;
  const ev = Object.fromEntries((g.evidence || []).map((e) => [e.id, e]));
  const steps = g.phases.flatMap((p, pi) => p.steps.map((s, si) => ({ ...s, key: `${pi}.${si}`, phase: p.name })));
  const done = loadProgress(g);
  const kinds = (g.evidence || []).reduce((a, e) => ((a[e.kind] = (a[e.kind] || 0) + 1), a), {});
  const live = g.meta?.generated_by === "live-agent";

  const evChips = (ids) =>
    (ids || []).length
      ? ids.map((id) => ev[id] ? `<button class="pill evchip k-${esc(ev[id].kind)}" data-ev="${esc(id)}" title="${esc(ev[id].title)}">${esc(KIND[ev[id].kind]?.label || ev[id].kind)} · ${esc(id)}</button>` : "").join("")
      : `<span class="unsupported">No source cited</span>`;

  $app.innerHTML = `
    <div class="crumbs"><a href="#/">Library</a> › ${esc(g.app)}</div>
    <div class="g-head">
      <div>
        <h1>${esc(g.app)} OAuth app setup</h1>
        <div class="provider">${esc(g.provider)} · ${esc(g.category)} · ${link(g.website, g.website.replace(/^https?:\/\//, ""))}</div>
        <div class="tags">
          ${diffPill(g.verdict.difficulty)}
          ${live ? pill("badge-live", "Live agent guide") : pill("badge-lib", "Curated library guide")}
          ${pill("o-you", `Confidence: ${esc(g.confidence)}`)}
          <span class="pill o-you">Checked ${esc(g.meta?.generated_at || "")}</span>
        </div>
      </div>
      <div class="actions">
        <button class="btn" id="share">🔗 Copy link</button>
        <button class="btn" id="md">Copy as Markdown</button>
        <button class="btn" id="dl">Download .md</button>
        <button class="btn" onclick="window.print()">Print</button>
      </div>
    </div>
    <p class="summary">${esc(g.summary)}</p>

    <div class="verdict">
      <div class="headline">${diffPill(g.verdict.difficulty)} ${esc(g.verdict.headline)}</div>
      <div class="tiles">
        <div class="tile"><div class="lab">Your first connection</div><div class="val">${tileVal(g.verdict.time_to_first_connection)}</div></div>
        <div class="tile"><div class="lab">Any user can connect</div><div class="val">${tileVal(g.verdict.time_to_production)}</div></div>
        <div class="tile"><div class="lab">Hands-on effort</div><div class="val">${tileVal(g.verdict.hands_on_effort)}</div></div>
        <div class="tile"><div class="lab">Approval wait</div><div class="val">${tileVal(g.verdict.approval_wait)}</div></div>
        <div class="tile"><div class="lab">Cost</div><div class="val">${tileVal(g.verdict.cost)}</div></div>
      </div>
      <div class="decided"><b>What decides it:</b> ${esc(g.verdict.decided_by)}</div>
    </div>

    <div class="track">
      <div><h3>Can you start without your own OAuth app?</h3><p>${esc(g.own_app.managed_option)}</p></div>
      <div><h3>When you need your own</h3><p>${esc(g.own_app.when_you_need_your_own)}</p></div>
    </div>

    ${live ? `<div class="note" style="margin-top:1rem">Generated live by an agent and not reviewed by a person. ${esc(g.meta.verification)}</div>` : g.meta?.verification ? `<div class="note info" style="margin-top:1rem"><b>Verification:</b> ${esc(g.meta.verification)}</div>` : ""}

    <div class="layout">
      <div>
        <section class="box" id="steps">
          <h2>Your path</h2>
          ${g.prerequisites?.length ? `<p style="margin:.2rem 0 .4rem;color:var(--ink-3);font-size:.85rem;text-transform:uppercase;letter-spacing:.04em">Have these ready</p>
            <ul class="clean">${g.prerequisites.map((p) => `<li><b>${esc(p.item)}</b> — ${esc(p.why)}</li>`).join("")}</ul>` : ""}
          ${g.phases.map((p, pi) => `
            <div class="phase" style="margin-top:1.2rem">
              <div class="phase-head">
                <h3>${pi + 1}. ${esc(p.name)}</h3>
                <span class="meta">${esc(p.duration)}</span>
              </div>
              ${p.gate ? `<div class="gate">→ ${esc(p.gate)}</div>` : ""}
              ${p.steps.map((s, si) => {
                const key = `${pi}.${si}`;
                const o = OWNER[s.owner] || OWNER.you;
                return `
                <div class="step ${done.has(key) ? "done" : ""}" data-key="${key}">
                  <input type="checkbox" ${done.has(key) ? "checked" : ""} aria-label="Mark done: ${esc(s.title)}" />
                  <div>
                    <div class="st-title">${esc(s.title)} ${pill(`o-${s.owner}`, `${o.icon} ${esc(o.label)}`)}</div>
                    <div class="st-detail">${esc(s.detail)}</div>
                    <div class="st-foot">${safeUrl(s.link) ? link(s.link, "Open ↗") + " · " : ""}${evChips(s.evidence)}</div>
                  </div>
                </div>`;
              }).join("")}
            </div>`).join("")}
        </section>

        ${g.scopes?.length ? `
        <section class="box" id="scopes">
          <h2>Scopes and what they trigger</h2>
          <table><thead><tr><th>Scope</th><th>Why an agent needs it</th><th>Tier</th></tr></thead><tbody>
            ${g.scopes.map((s) => `<tr><td><code>${esc(s.scope)}</code></td><td>${esc(s.purpose)}${s.note ? `<div style="color:var(--ink-3);font-size:.84rem;margin-top:.2rem">${esc(s.note)}</div>` : ""}</td><td>${pill(s.tier === "basic" ? "d-easy" : s.tier === "sensitive" ? "d-moderate" : s.tier === "paid" ? "d-moderate" : "d-very_hard", esc(TIER[s.tier] || s.tier))}</td></tr>`).join("")}
          </tbody></table>
        </section>` : ""}

        <section class="box" id="review">
          <h2>Review and approval</h2>
          <dl class="kv">
            <dt>When it's required</dt><dd>${esc(g.review.required)}</dd>
            <dt>Process</dt><dd>${esc(g.review.process)}</dd>
            <dt>Typical wait</dt><dd>${esc(g.review.typical_wait)}</dd>
          </dl>
          ${g.review.reviewers_check?.length ? `<h3 style="margin-top:.9rem">What reviewers check</h3><ul class="clean">${g.review.reviewers_check.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
          ${g.limits_before_approval?.length ? `<h3 style="margin-top:.9rem">Limits until you're approved</h3><ul class="clean">${g.limits_before_approval.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        </section>

        ${g.gotchas?.length ? `
        <section class="box" id="gotchas">
          <h2>Requirements and nuances</h2>
          ${g.gotchas.map((x) => `<div class="gotcha ${esc(x.severity)}"><b>${pill(x.severity === "blocker" ? "d-very_hard" : x.severity === "warning" ? "d-moderate" : "k-docs", esc(x.severity))} ${esc(x.title)}</b><p>${esc(x.detail)}</p><div class="st-foot">${evChips(x.evidence)}</div></div>`).join("")}
        </section>` : ""}

        ${g.troubleshooting?.length ? `
        <section class="box" id="trouble">
          <h2>If you get stuck</h2>
          ${g.troubleshooting.map((t) => `<details class="trouble"><summary>${esc(t.symptom)}</summary><p><b>Cause:</b> ${esc(t.cause)}</p><p><b>Fix:</b> ${esc(t.fix)}</p></details>`).join("")}
        </section>` : ""}

        <section class="box" id="handoff">
          <h2>What an agent can do vs. what you must do</h2>
          <div class="handoff">
            <div><h3>🤖 Agent can do</h3><ul class="clean">${g.handoff.agent_can.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
            <div><h3>👤 You must do</h3><ul class="clean">${g.handoff.you_must.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          </div>
        </section>

        ${g.artifacts?.length ? `
        <section class="box" id="artifacts">
          <h2>Ready-to-use artifacts</h2>
          ${g.artifacts.map((a, i) => `<div class="artifact"><div class="bar"><span>${esc(a.name)}</span><button class="btn" data-art="${i}">Copy</button></div><pre><code>${esc(a.content)}</code></pre></div>`).join("")}
        </section>` : ""}

        <section class="box" id="config">
          <h2>OAuth configuration</h2>
          <dl class="kv">
            <dt>Authorize URL</dt><dd><code>${esc(g.config.authorize_url)}</code></dd>
            <dt>Token URL</dt><dd><code>${esc(g.config.token_url)}</code></dd>
            <dt>Redirect URI rules</dt><dd>${esc(g.config.redirect_uri_rules)}</dd>
            <dt>PKCE</dt><dd>${esc(g.config.pkce)}</dd>
            <dt>Refresh tokens</dt><dd>${esc(g.config.refresh_tokens)}</dd>
            <dt>Dynamic client registration</dt><dd>${esc(g.config.dynamic_client_registration)}</dd>
          </dl>
        </section>

        <section class="box" id="evidence">
          <h2>Evidence</h2>
          ${(g.evidence || []).map((e) => `
            <div class="ev" id="ev-${esc(e.id)}">
              <div class="id">${esc(e.id)}</div>
              <div>
                <div class="t">${pill(`k-${esc(e.kind)}`, esc(KIND[e.kind]?.label || e.kind), KIND[e.kind]?.tip)} ${esc(e.title)}</div>
                <div class="f">${esc(e.finding)}</div>
                <div class="u">${link(e.url)} · checked ${esc(e.checked_at)}</div>
              </div>
            </div>`).join("")}
        </section>

        ${g.uncertainties?.length ? `
        <section class="box" id="uncertain">
          <h2>What we couldn't verify</h2>
          <ul class="clean">${g.uncertainties.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </section>` : ""}
      </div>

      <aside class="side">
        <div class="box">
          <h3>Your progress</h3>
          <div class="progress"><i id="bar"></i></div>
          <div class="next" id="next"></div>
        </div>
        <div class="box">
          <h3 style="margin-bottom:.4rem">Evidence behind this guide</h3>
          <div class="evsum">${Object.keys(KIND).filter((k) => kinds[k]).map((k) => pill(`k-${k}`, `${kinds[k]} ${KIND[k].label.toLowerCase()}`, KIND[k].tip)).join("")}</div>
          <p style="font-size:.82rem;color:var(--ink-3);margin:.5rem 0 0">${g.uncertainties?.length || 0} open question(s) listed at the end.</p>
        </div>
        <nav class="box toc">
          <h3 style="margin-bottom:.3rem">On this page</h3>
          <a href="#steps" data-jump>Your path</a>
          ${g.scopes?.length ? `<a href="#scopes" data-jump>Scopes</a>` : ""}
          <a href="#review" data-jump>Review and approval</a>
          ${g.gotchas?.length ? `<a href="#gotchas" data-jump>Requirements and nuances</a>` : ""}
          ${g.troubleshooting?.length ? `<a href="#trouble" data-jump>If you get stuck</a>` : ""}
          <a href="#handoff" data-jump>Agent vs. you</a>
          ${g.artifacts?.length ? `<a href="#artifacts" data-jump>Artifacts</a>` : ""}
          <a href="#config" data-jump>OAuth configuration</a>
          <a href="#evidence" data-jump>Evidence</a>
        </nav>
      </aside>
    </div>`;

  const updateProgress = () => {
    const n = steps.filter((s) => done.has(s.key)).length;
    document.getElementById("bar").style.width = `${steps.length ? (100 * n) / steps.length : 0}%`;
    const nx = steps.find((s) => !done.has(s.key));
    document.getElementById("next").innerHTML = nx
      ? `${n} of ${steps.length} steps done. Next:<b>${esc(nx.title)}</b><span style="font-size:.82rem">${esc(nx.phase)} · ${OWNER[nx.owner]?.icon || ""} ${esc(OWNER[nx.owner]?.label || "")}</span>`
      : `All ${steps.length} steps done. 🎉`;
  };
  updateProgress();

  $app.querySelectorAll(".step input").forEach((cb) =>
    cb.addEventListener("change", () => {
      const row = cb.closest(".step");
      cb.checked ? done.add(row.dataset.key) : done.delete(row.dataset.key);
      row.classList.toggle("done", cb.checked);
      localStorage.setItem(progressKey(g), JSON.stringify([...done]));
      updateProgress();
    }),
  );
  state.current = g;

  const shareUrl = async () => {
    if (source === "library") return `${location.origin}/#/guide/${g.id}`;
    return `${location.origin}/#${hash || "/g/" + (await encodeGuide(g))}`;
  };
  document.getElementById("share").onclick = async () => copy(await shareUrl(), "Share link copied");
  document.getElementById("md").onclick = async () => copy(toMarkdown(g, await shareUrl()), "Markdown copied");
  document.getElementById("dl").onclick = async () => {
    const blob = new Blob([toMarkdown(g, await shareUrl())], { type: "text/markdown" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${g.id}-oauth-setup.md` });
    a.click();
    URL.revokeObjectURL(a.href);
  };
}

function toMarkdown(g, url) {
  const ev = Object.fromEntries((g.evidence || []).map((e) => [e.id, e]));
  const refs = (ids) => (ids || []).map((id) => (ev[id] ? `[${id}]` : "")).join("") || "[no source]";
  const L = [];
  L.push(`# ${g.app} OAuth app setup`, "", `**Difficulty:** ${DIFF[g.verdict.difficulty]?.label} · **Confidence:** ${g.confidence} · checked ${g.meta?.generated_at}${g.meta?.generated_by === "live-agent" ? " · generated live by an agent, not human-reviewed" : ""}`, "", g.summary, "");
  L.push(`| Your first connection | Any user can connect | Hands-on | Approval wait | Cost |`, `|---|---|---|---|---|`, `| ${g.verdict.time_to_first_connection} | ${g.verdict.time_to_production} | ${g.verdict.hands_on_effort} | ${g.verdict.approval_wait} | ${g.verdict.cost} |`, "");
  L.push(`**What decides it:** ${g.verdict.decided_by}`, "", `**Start without your own app?** ${g.own_app.managed_option}`, "", `**When you need your own:** ${g.own_app.when_you_need_your_own}`, "");
  if (g.prerequisites?.length) L.push("## Have these ready", ...g.prerequisites.map((p) => `- **${p.item}** — ${p.why}`), "");
  L.push("## Steps");
  g.phases.forEach((p, i) => {
    L.push("", `### ${i + 1}. ${p.name} (${p.duration})`, p.gate ? `_Unlocks: ${p.gate}_` : "", "");
    p.steps.forEach((s) => L.push(`- [ ] **${s.title}** (${OWNER[s.owner]?.label || s.owner}) — ${s.detail}${s.link ? ` ${s.link}` : ""} ${refs(s.evidence)}`));
  });
  if (g.scopes?.length) L.push("", "## Scopes", "| Scope | Purpose | Tier |", "|---|---|---|", ...g.scopes.map((s) => `| \`${s.scope}\` | ${s.purpose} | ${TIER[s.tier] || s.tier} |`));
  L.push("", "## Review and approval", `- **When required:** ${g.review.required}`, `- **Process:** ${g.review.process}`, `- **Typical wait:** ${g.review.typical_wait}`);
  if (g.limits_before_approval?.length) L.push("", "**Limits until approved:**", ...g.limits_before_approval.map((x) => `- ${x}`));
  if (g.gotchas?.length) L.push("", "## Requirements and nuances", ...g.gotchas.map((x) => `- **${x.severity.toUpperCase()}: ${x.title}** — ${x.detail} ${refs(x.evidence)}`));
  if (g.troubleshooting?.length) L.push("", "## If you get stuck", ...g.troubleshooting.map((t) => `- **${t.symptom}** — Cause: ${t.cause} Fix: ${t.fix}`));
  L.push("", "## Agent vs. you", "**Agent can do:**", ...g.handoff.agent_can.map((x) => `- ${x}`), "", "**You must do:**", ...g.handoff.you_must.map((x) => `- ${x}`));
  for (const a of g.artifacts || []) L.push("", `### ${a.name}`, "```" + (a.language || ""), a.content, "```");
  L.push("", "## Evidence", ...(g.evidence || []).map((e) => `- [${e.id}] (${KIND[e.kind]?.label || e.kind}) ${e.title} — ${e.finding} ${e.url} (checked ${e.checked_at})`));
  if (g.uncertainties?.length) L.push("", "## Not verified", ...g.uncertainties.map((x) => `- ${x}`));
  L.push("", `---`, `Guide: ${url}`);
  return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
}

// ---------- live generation ----------
const ICON = { status: "•", search: "🔎", search_result: "↳", fetch: "📄", probe: "🧪", probe_result: "✓", note: "💭", error: "⚠️" };

function renderLive(query) {
  document.title = `Researching ${query} · OAuth Guide Navigator`;
  const startedInApp = state.run?.query === query && !state.run.started;
  $app.innerHTML = `
    <div class="crumbs"><a href="#/">Library</a> › Live research</div>
    <div class="live">
      <div class="live-head">
        <div><h1 id="lh">Researching “${esc(query)}”</h1><div class="sub" style="color:var(--ink-3);font-size:.9rem">Searching provider docs, probing OAuth endpoints live, then writing the guide.</div></div>
        <div><span class="timer" id="timer"></span> <button class="btn" id="startbtn" ${startedInApp ? "hidden" : ""}>Start research</button></div>
      </div>
      <ul class="log" id="log"></ul>
    </div>`;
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
    document.getElementById("startbtn").hidden = true;
    state.run = { query, started: true };
    runLive(query, add);
  };
  if (startedInApp) go();
  else document.getElementById("startbtn").onclick = go;
}

async function runLive(query, add) {
  const t0 = Date.now();
  const timer = document.getElementById("timer");
  const tick = setInterval(() => { if (timer) timer.innerHTML = `<span class="spinner"></span> ${Math.round((Date.now() - t0) / 1000)}s`; }, 500);
  add("status", "Contacting the research agent…", t0);
  try {
    const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: query }) });
    if (!res.ok || !res.body) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `HTTP ${res.status}`);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    let guide = null;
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
        if (ev.type === "ping") continue;
        if (ev.type === "guide") guide = ev.guide;
        else if (ev.type === "error") throw new Error(ev.message);
        else add(ev.type, ev.label, t0);
      }
    }
    if (!guide) throw new Error("The connection closed before the guide was finished.");
    add("status", "Guide ready.", t0);
    const hash = `/g/${await encodeGuide(guide)}`;
    recent.add({ hash, app: guide.app, difficulty: guide.verdict.difficulty, headline: guide.verdict.headline, date: guide.meta?.generated_at });
    clearInterval(tick);
    location.hash = `#${hash}`;
  } catch (e) {
    add("error", e.message || String(e), t0);
    clearInterval(tick);
    if (timer) timer.textContent = "Stopped";
  } finally {
    clearInterval(tick);
  }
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
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = [];
  let list = null;
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^(#{1,3}) (.*)/);
    const li = line.match(/^\s*[-*] (.*)/);
    if (!li && list) { out.push(`</${list}>`); list = null; }
    if (m) out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    else if (li) { if (!list) { out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(li[1])}</li>`); }
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`</${list}>`);
  return out.join("\n");
}

route();
