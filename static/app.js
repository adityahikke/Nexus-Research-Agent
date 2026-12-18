const $ = (s) => document.querySelector(s);

const AGENTS = [
  ["🔎", "Search Agent", "Searching the web"],
  ["📖", "Reader Agent", "Scraping top source"],
  ["✍️", "Writer", "Drafting the report"],
  ["🧐", "Critic", "Reviewing the report"],
];
const TABS = [
  ["report", "Report"],
  ["feedback", "Critic feedback"],
  ["search_results", "Search results"],
  ["scraped_content", "Scraped content"],
];

const S = { topic: "", jobId: null, since: 0, result: null, tab: "report", t0: 0, clock: null, timer: null, fails: 0 };

/* ---------- API ---------- */
async function api(url, opts) {
  const res = await fetch(url, opts);
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    const d = data && data.detail;
    throw new Error(typeof d === "string" ? d : (d && d[0] && d[0].msg) || `Request failed (${res.status})`);
  }
  return data;
}

/* ---------- views ---------- */
function show(id) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function setPill(kind, text) {
  $("#pill").className = "pill " + kind;
  $("#pillText").textContent = text;
}

/* ---------- pipeline ---------- */
function buildPipe() {
  $("#pipe").innerHTML = AGENTS.map(([ico, name], i) =>
    `${i ? '<div class="link"></div>' : ""}
     <div class="node glass"><div class="ico">${ico}</div><h3>${name}</h3><p class="st">Waiting</p></div>`
  ).join("");
}

function renderPipe(status, step) {
  const nodes = [...document.querySelectorAll(".node")];
  const links = [...document.querySelectorAll(".link")];
  nodes.forEach((n, k) => {
    const done = status === "done" || step > k + 1;
    const active = status === "running" && step === k + 1;
    const fail = status === "error" && step === k + 1;
    n.className = "node glass" + (done ? " done" : active ? " active" : fail ? " fail" : "");
    n.querySelector(".st").textContent = done ? "Complete" : active ? AGENTS[k][2] : fail ? "Stopped here" : "Waiting";
  });
  links.forEach((l, j) => {
    const nodeDone = status === "done" || step > j + 1;
    const next = status === "done" || step > j + 2;
    l.className = "link" + (next ? " full" : nodeDone && status === "running" ? " flow" : "");
  });
  const pct = status === "done" ? 100 : Math.max(0, (step - 1) * 25 + (status === "running" ? 10 : 0));
  $("#bar").style.width = pct + "%";
}

function appendLogs(lines) {
  const box = $("#log");
  if (lines.length && S.since === 0) box.innerHTML = "";
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  lines.forEach((t) => {
    const p = document.createElement("p");
    p.textContent = t;
    if (/^\s*step\s*\d\s*-/i.test(t)) p.className = "step";
    box.appendChild(p);
  });
  if (stick) box.scrollTop = box.scrollHeight;
}

/* ---------- clock ---------- */
function tick() {
  const s = Math.floor((Date.now() - S.t0) / 1000);
  $("#clock").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
const stopClock = () => clearInterval(S.clock);

/* ---------- run lifecycle ---------- */
async function start(topic) {
  const btn = $("#form button");
  btn.disabled = true;
  $("#formErr").hidden = true;
  try {
    const { job_id } = await api("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic }),
    });
    Object.assign(S, { topic, jobId: job_id, since: 0, result: null, tab: "report", fails: 0, t0: Date.now() });
    $("#runTopic").textContent = topic;
    $("#alert").hidden = true;
    $("#results").hidden = true;
    $("#consoleBox").hidden = false;
    $("#log").innerHTML = '<p class="muted">Waiting for the first agent to start…</p>';
    buildPipe();
    renderPipe("queued", 0);
    setPill("run", "Agents working");
    show("run");
    stopClock();
    tick();
    S.clock = setInterval(tick, 1000);
    poll();
  } catch (e) {
    $("#formErr").textContent = e.message || "Could not reach the server. Is it running?";
    $("#formErr").hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function poll() {
  clearTimeout(S.timer);
  try {
    const j = await api(`/api/jobs/${S.jobId}?since=${S.since}`);
    S.fails = 0;
    appendLogs(j.logs);
    S.since = j.log_total;
    renderPipe(j.status, j.step);
    if (j.status === "done") return finish(j.result);
    if (j.status === "error") return fail(j.error);
  } catch (e) {
    if (++S.fails >= 4) return fail(e.message || "Lost connection to the server.");
  }
  S.timer = setTimeout(poll, 1000);
}

function finish(result) {
  stopClock();
  S.result = result;
  setPill("done", "Research complete");
  $("#results").hidden = false;
  drawTabs();
  drawPanel();
  setTimeout(() => $("#results").scrollIntoView({ behavior: "smooth", block: "start" }), 400);
}

function fail(msg) {
  stopClock();
  setPill("err", "Failed");
  $("#alertMsg").textContent = msg || "Something went wrong while running the agents.";
  $("#alert").hidden = false;
}

/* ---------- results ---------- */
function drawTabs() {
  $("#tabs").innerHTML = TABS.map(([k, l]) =>
    `<button class="tab${k === S.tab ? " on" : ""}" data-k="${k}">${l}</button>`).join("");
}

function md(text) {
  if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(text));
  const d = document.createElement("div");
  d.style.whiteSpace = "pre-wrap";
  d.textContent = text;
  return d.outerHTML;
}

function drawPanel() {
  const text = ((S.result || {})[S.tab] || "").trim();
  const p = $("#panel");
  p.innerHTML = text ? md(text) : '<p class="empty">This agent returned no content for this topic.</p>';
  p.classList.remove("swap");
  void p.offsetWidth;
  p.classList.add("swap");
  p.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
}

function flash(btn, text) {
  const s = btn.querySelector("span"), old = s.textContent;
  s.textContent = text;
  setTimeout(() => (s.textContent = old), 1500);
}

/* ---------- events ---------- */
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("#topic").value.trim();
  if (t.length < 3) {
    $("#formErr").textContent = "Enter at least 3 characters so the agents have something to research.";
    $("#formErr").hidden = false;
    return;
  }
  start(t);
});
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b) return;
  S.tab = b.dataset.k;
  drawTabs();
  drawPanel();
});
$("#copy").addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText((S.result || {})[S.tab] || ""); flash(e.currentTarget, "Copied"); }
  catch { flash(e.currentTarget, "Copy failed"); }
});
$("#dl").addEventListener("click", () => {
  const body = (S.result || {})[S.tab] || "";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/markdown" }));
  a.download = (S.topic.slice(0, 40).replace(/[^\w]+/g, "-") || "research") + "-" + S.tab + ".md";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#again").addEventListener("click", () => { setPill("", "Ready"); $("#bar").style.width = "0"; show("home"); $("#topic").focus(); });
$("#retry").addEventListener("click", () => start(S.topic));
