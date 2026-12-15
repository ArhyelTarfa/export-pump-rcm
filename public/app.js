"use strict";
/* Export Pump RCM web tool. One script, no build step.
   Part 1: helpers, data loading, decision rules, charts. */
(() => {
const PUMPS = ["P-101A", "P-101B", "P-101C", "P-101D", "P-101E"];
const PCOL = { "P-101A": "#B1000F", "P-101B": "#1F5C8A", "P-101C": "#2E7D32", "P-101D": "#E43117", "P-101E": "#6A3D9A" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const VIB_FIELDS = [["vel_v", "Velocity V"], ["vel_h", "Velocity H"], ["vel_a", "Velocity A"], ["acc_v", "Acceleration V"], ["acc_h", "Acceleration H"]];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $("#main");

const S = { token: null, user: null, settings: null, rounds: [], routeVib: [], tests: [], rcm: [], users: [] };
let D = {};
let UI = {};
let uiKey = "";

// ---------- small helpers ----------
const esc = (v) => (v === null || v === undefined ? "" : String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dms = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const isoFromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso, n) => isoFromMs(dms(iso) + n * 864e5);
const daysBetween = (a, b) => (dms(b) - dms(a)) / 864e5;
const fmtDate = (iso) => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return `${d}-${MON[+m - 1]}-${y}`; };
const fmtDT = (iso, t) => fmtDate(iso) + (t ? " " + t : "");
const monYear = (ms) => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const ddmmyyyy = (iso) => { const [y, m, d] = iso.split("-"); return `${d}-${m}-${y}`; };
function monthsDiff(a, b) { // Excel DATEDIF(a, b, "m")
  const [y1, m1, d1] = a.split("-").map(Number), [y2, m2, d2] = b.split("-").map(Number);
  let m = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) m--;
  return m;
}
const roundTo = (x, dp) => { const f = 10 ** dp; return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9)) / f; }; // Excel ROUND
const fmtE = (x) => (x === null || x === undefined ? "" : (Math.round(x * 10) / 10).toFixed(1));
const fmtN = (x, dp = 1) => { if (x === null || x === undefined || x === "") return ""; const n = Number(x); return Number.isInteger(n) ? String(n) : n.toFixed(dp); };
const fmtV = (x, dp = 1) => (x === null || x === undefined || x === "" ? "" : Number(x).toFixed(dp));
const fmtSigned = (x) => (x === null || x === undefined ? "" : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1));
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
const listText = (a) => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));
const plate = (p, link = true) => (link ? `<a class="plate" href="#/pumps/${esc(p)}">${esc(p)}</a>` : `<span class="plate">${esc(p)}</span>`);
const canEdit = () => S.user && (S.user.role === "admin" || S.user.role === "editor");
const isAdmin = () => S.user && S.user.role === "admin";
const store = {
  get() { try { return localStorage.getItem("pumpToken"); } catch { return null; } },
  set(t) { try { localStorage.setItem("pumpToken", t); } catch { /* private mode */ } },
  clear() { try { localStorage.removeItem("pumpToken"); } catch { /* ignore */ } },
};

// ---------- feedback ----------
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}
let busyCount = 0;
function busy(on, msg) {
  busyCount = Math.max(0, busyCount + (on ? 1 : -1));
  $("#busyMsg").textContent = msg || "Loading data…";
  $("#busy").hidden = busyCount === 0;
}
function openDlg({ title, body, foot = "", cls = "" }) {
  const d = $("#dlg");
  d.className = cls;
  d.innerHTML = `<div class="dlg-head"><h3>${esc(title)}</h3><button class="btn ghost" type="button" data-close>Close</button></div>
    <div class="dlg-body">${body}</div>${foot ? `<div class="dlg-foot">${foot}</div>` : ""}`;
  if (!d.open) d.showModal();
  d.querySelector("[data-close]").onclick = () => d.close();
  return d;
}

// ---------- API ----------
async function api(method, path, body, { quiet = false } = {}) {
  let slow;
  if (!quiet) slow = setTimeout(() => { $("#busyMsg").textContent = "Still working. The first request after a quiet spell can take a few seconds…"; }, 4000);
  try {
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(S.token ? { authorization: "Bearer " + S.token } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error("Can't reach the server. Check your connection and try again.");
    }
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (res.status === 401 && S.token && path !== "/api/auth/password") {
      signOut("Your session has ended. Sign in again.");
      throw new Error("Your session has ended. Sign in again.");
    }
    if (!res.ok) throw new Error((data && data.error) || "Something went wrong on the server. Try again.");
    return data;
  } finally {
    clearTimeout(slow);
  }
}

// ---------- decision rules (same as the toolkit's Decision dashboard) ----------
function levelOf(decision) {
  if (!decision) return "none";
  if (decision.startsWith("Down")) return "down";
  if (decision.startsWith("Overhaul")) return "overhaul";
  if (decision.startsWith("Inspect") || decision.startsWith("Test now") || decision.startsWith("Repair")) return "act";
  if (decision.startsWith("Plan") || decision.startsWith("Watch")) return "plan";
  if (decision.startsWith("OK")) return "ok";
  return "none";
}
function effLevel(e) {
  const T = S.settings.triggers;
  if (e === null || e === undefined) return "none";
  if (e < T.overhaul) return "overhaul";
  if (e < T.inspect) return "act";
  if (e < T.watch) return "plan";
  return "ok";
}
const badge = (text, level) => `<span class="badge ${level}">${esc(text)}</span>`;

// tests = one pump's tests (any order). Returns the toolkit's columns B..L and the decision as of asOf.
function decide(tests, asOf) {
  const T = S.settings.triggers;
  const upto = tests.filter((t) => t.date <= asOf);
  const effDates = [...new Set(upto.filter((t) => t.efficiency !== null && t.efficiency !== undefined).map((t) => t.date))].sort();
  const avgOn = (d) => mean(upto.filter((t) => t.date === d && t.efficiency !== null && t.efficiency !== undefined).map((t) => Number(t.efficiency)));
  const last = effDates.at(-1) || null;
  const eff = last ? avgOn(last) : null;
  const prev = effDates.length > 1 ? effDates.at(-2) : null;
  const prevEff = prev ? avgOn(prev) : null;
  const change = prev ? roundTo((eff - prevEff) / (daysBetween(prev, last) / 30.44), 1) : null;
  let monthsToTrigger = null;
  if (change !== null && change < 0) monthsToTrigger = eff <= T.inspect ? 0 : roundTo((eff - T.inspect) / -change, 1);
  const forecastMs = monthsToTrigger !== null ? dms(last) + monthsToTrigger * 30.44 * 864e5 : null;
  const forecastText = change === null ? "Need 2 tests" : monthsToTrigger === null ? "Not falling" : monYear(forecastMs);
  const monthsSince = last ? monthsDiff(last, asOf) : null;
  const downAfter = upto.some((t) => t.state === "Down" && (!last || t.date > last));
  const afterRepairBelow = last && upto.some((t) => t.date === last && t.reading_type === "After repair") && eff < T.afterRepair;
  const asOfMs = dms(asOf);
  let decision;
  if (downAfter) decision = "Down: repair, then re-test";
  else if (eff === null) decision = "No test yet";
  else if (afterRepairBelow) decision = "Repair below target: re-inspect";
  else if (eff < T.overhaul) decision = "Overhaul now";
  else if (eff < T.inspect) decision = "Inspect valves and packing now";
  else if (forecastMs !== null && forecastMs < asOfMs) decision = `Test now: forecast below trigger since ${monYear(forecastMs)}`;
  else if (forecastMs !== null && forecastMs <= asOfMs + 91 * 864e5) decision = `Plan inspection before ${monYear(forecastMs)}`;
  else if (eff < T.watch) decision = "Watch: test monthly";
  else decision = "OK: routine monitoring";
  const level = levelOf(decision);
  const needs = ["down", "overhaul", "act"].includes(level) ? "action" : level === "plan" ? "plan" : "none";
  const interval = Number(S.settings.testIntervalMonths) || 1;
  const monthsFloat = last ? daysBetween(last, asOf) / 30.44 : null;
  const due = monthsFloat === null ? "none" : monthsFloat >= 2 * interval ? "overdue" : monthsFloat >= interval ? "due" : "ok";
  const lastAny = upto.map((t) => t.date).sort().at(-1) || null;
  return { last, eff, prev, prevEff, change, monthsToTrigger, forecastMs, forecastText, monthsSince, decision, level, needs, due, downAfter, lastAny };
}

// Status column of the toolkit's Volumetric test tab, for one test row.
function testStatus(t) {
  const T = S.settings.triggers;
  const e = t.efficiency;
  if (t.state === "Down") return "Act: pump down";
  if ((e === null || e === undefined) && (t.bearing_temp === null || t.bearing_temp === undefined)) return "";
  if (t.bearing_temp !== null && t.bearing_temp !== undefined && t.bearing_temp > T.bearingMax) return "Act: check bearing";
  if (e === null || e === undefined) return "OK";
  if (t.reading_type === "After repair" && e < T.afterRepair) return "Act: repair below target";
  if (e < T.overhaul) return "Act: overhaul";
  if (e < T.inspect) return "Act: inspect valves and packing";
  if (e < T.watch) return "Watch";
  return "OK";
}
const statusLevel = (s) => (!s ? "none" : s.startsWith("Act") ? "act" : s.startsWith("Watch") ? "plan" : "ok");

// ---------- vibration ----------
const maxOf = (arr) => { const v = arr.filter((x) => x !== null && x !== undefined).map(Number); return v.length ? Math.max(...v) : null; };
const minOf = (arr) => { const v = arr.filter((x) => x !== null && x !== undefined).map(Number); return v.length ? Math.min(...v) : null; };
function pointStatus(r) {
  const V = S.settings.vibration;
  const vel = maxOf([r.vel_v, r.vel_h, r.vel_a]);
  const acc = maxOf([r.acc_v, r.acc_h]);
  const over = (x, lim) => x !== null && lim !== null && lim !== undefined && lim !== "" && x >= Number(lim);
  let status = "";
  if (vel !== null || acc !== null) {
    if (over(vel, V.velAct) || over(acc, V.accAct)) status = "Act";
    else if (over(vel, V.velWatch) || over(acc, V.accWatch)) status = "Watch";
    else status = "OK";
  }
  return { vel, acc, status };
}
const vibLevel = (s) => (s === "Act" ? "act" : s === "Watch" ? "plan" : s === "OK" ? "ok" : "none");
function worstStatus(list) {
  if (list.includes("Act")) return "Act";
  if (list.includes("Watch")) return "Watch";
  if (list.includes("OK")) return "OK";
  return "";
}
// Latest vibration readings for a pump: the newest round that has readings, else the undated route report.
function latestVib(pump) {
  for (const r of S.rounds) {
    const rp = r.pumps.find((x) => x.pump === pump);
    if (rp && rp.vib && rp.vib.length) return { date: r.date, time: r.time, source: "Round", readings: rp.vib, roundId: r.id };
  }
  const route = S.routeVib.filter((v) => v.pump === pump);
  if (route.length) return { date: null, time: null, source: "Route report", readings: route };
  return null;
}
function vibSummary(pump) {
  const lv = latestVib(pump);
  if (!lv) return { status: "", worstVel: null, lv: null };
  const st = lv.readings.map(pointStatus);
  return { status: worstStatus(st.map((x) => x.status)), worstVel: maxOf(st.map((x) => x.vel)), worstAcc: maxOf(st.map((x) => x.acc)), lv };
}

// ---------- round findings (toolkit "What is abnormal", plus vibration) ----------
function findingsOf(rp) {
  const L = S.settings.lists, T = S.settings.triggers;
  const f = [];
  const first = (k) => L[k] && L[k][0];
  if (rp.status === "Down") f.push({ k: "down", t: "Pump down" });
  if (rp.status !== "Running") return f;
  if (rp.oil && rp.oil !== first("oil")) f.push({ k: "oil", t: "Oil " + rp.oil.toLowerCase() });
  if (rp.packing && rp.packing === L.packing.at(-1)) f.push({ k: "packing", t: "Packing " + rp.packing.toLowerCase() });
  if (rp.belts && rp.belts !== first("belts")) f.push({ k: "belts", t: "Belts " + rp.belts.toLowerCase() });
  if (rp.noise && rp.noise !== first("noise")) f.push({ k: "noise", t: "Noise or knocking" });
  if (rp.bearing_temp !== null && rp.bearing_temp !== undefined && rp.bearing_temp !== "" && Number(rp.bearing_temp) > T.bearingMax) f.push({ k: "bearing", t: `Bearing hot (${fmtN(rp.bearing_temp)} °C)` });
  if (rp.dampener && rp.dampener !== first("dampener")) f.push({ k: "dampener", t: "Dampener " + rp.dampener.toLowerCase() });
  if (rp.other_leaks && rp.other_leaks !== first("otherLeaks")) f.push({ k: "leak", t: "Leak" });
  for (const v of rp.vib || []) {
    const s = pointStatus(v);
    if (s.status === "Act" || s.status === "Watch") f.push({ k: "vib", t: `Vibration ${s.status.toLowerCase()}: ${v.point} (${fmtN(s.vel)} mm/s)` });
  }
  return f;
}
const FINDING_KINDS = [["down", "Down"], ["oil", "Oil"], ["packing", "Packing"], ["belts", "Belts"], ["noise", "Noise"], ["bearing", "Bearing hot"], ["dampener", "Dampener"], ["leak", "Leak"], ["vib", "Vibration"]];

// ---------- derived data ----------
function index() {
  D = { today: todayISO() };
  S.rounds.sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")) || b.id - a.id);
  S.tests.sort((a, b) => a.date.localeCompare(b.date) || a.pump.localeCompare(b.pump) || a.id - b.id);
  D.testsByPump = Object.fromEntries(PUMPS.map((p) => [p, S.tests.filter((t) => t.pump === p)]));
  D.roundRows = [];
  for (const r of S.rounds) {
    for (const rp of r.pumps) {
      rp.findings = findingsOf(rp);
      D.roundRows.push({ round: r, rp });
    }
  }
  D.latestRound = S.rounds[0] || null;
  D.pump = {};
  for (const p of PUMPS) {
    const dec = decide(D.testsByPump[p], D.today);
    const vib = vibSummary(p);
    let atRound = null;
    for (const r of S.rounds) {
      const rp = r.pumps.find((x) => x.pump === p);
      if (rp) { atRound = { status: rp.status, date: r.date, time: r.time }; break; }
    }
    D.pump[p] = { ...dec, vib, atRound };
  }
  D.fleet = fleetSeries();
  D.lastTestDate = S.tests.map((t) => t.date).sort().at(-1) || null;
}

// Fleet capacity at each test date: each pump's latest test on or before that date; a pump down counts as zero.
function fleetSeries() {
  const rated = Number(S.settings.ratedFlow) || 179;
  const dates = [...new Set(S.tests.map((t) => t.date))].sort();
  return dates.map((d) => {
    let bph = 0;
    for (const p of PUMPS) {
      const upto = D.testsByPump[p].filter((t) => t.date <= d);
      const lastDate = upto.map((t) => t.date).at(-1);
      if (!lastDate) continue;
      const onDay = upto.filter((t) => t.date === lastDate);
      if (onDay.some((t) => t.state === "Down")) continue;
      const flows = onDay.map((t) => t.flow_bph).filter((x) => x !== null && x !== undefined).map(Number);
      if (flows.length) bph += mean(flows);
    }
    return { date: d, bph, pct: (bph / (rated * PUMPS.length)) * 100 };
  });
}

// ---------- charts (hand-written SVG) ----------
function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
function emptyBlock(title, text) {
  return `<div class="empty"><b>${esc(title)}</b>${esc(text || "")}</div>`;
}
/* o: { series: [{ name, color, points: [{ x: ms, y, label?, bad? }] }], yMin, yMax, xMin, xMax, refs: [{ y, color, dash, label }],
        band: { from, to }, markers: [{ x, label, color }], w, h, unit, aria, emptyTitle, emptyText } */
function lineChart(o) {
  const W = o.w || 600, H = o.h || 240, L = 44, R = o.refs && o.refs.length ? 78 : 16, T = 14, B = 30;
  const pts = o.series.flatMap((s) => s.points.filter((p) => p.y !== null && p.y !== undefined));
  if (!pts.length && !(o.markers && o.markers.length)) return emptyBlock(o.emptyTitle || "No data yet", o.emptyText);
  const xsAll = pts.map((p) => p.x).concat((o.markers || []).map((m) => m.x));
  let x0 = o.xMin ?? Math.min(...xsAll), x1 = o.xMax ?? Math.max(...xsAll);
  if (x1 - x0 < 864e5) { x0 -= 15 * 864e5; x1 += 15 * 864e5; }
  const ys = pts.map((p) => Number(p.y)).concat((o.refs || []).map((r) => r.y));
  let y0 = o.yMin ?? Math.min(...ys), y1 = o.yMax ?? Math.max(...ys);
  if (o.yMin === undefined || o.yMax === undefined) {
    const span = y1 - y0 || Math.abs(y1) || 1;
    if (o.yMin === undefined) y0 -= span * 0.12;
    if (o.yMax === undefined) y1 += span * 0.12;
  }
  const step = niceStep((y1 - y0) / 4);
  if (o.yMin === undefined) y0 = Math.floor(y0 / step) * step;
  if (o.yMax === undefined) y1 = Math.ceil(y1 / step) * step;
  if (y1 === y0) y1 = y0 + step;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  let g = "";
  if (o.band) {
    const a = Y(Math.min(o.band.to, y1)), b = Y(Math.max(o.band.from, y0));
    g += `<rect x="${L}" y="${a}" width="${W - L - R}" height="${Math.max(0, b - a)}" fill="#E3F1E7"/>`;
  }
  for (let v = y0; v <= y1 + 1e-9; v += step) {
    const y = Y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#ECECEC"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${esc(fmtN(roundTo(v, 2), 1))}</text>`;
  }
  for (const r of o.refs || []) {
    if (r.y < y0 || r.y > y1) continue;
    const y = Y(r.y);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${r.color}" stroke-width="1.4" stroke-dasharray="${r.dash || "5 4"}"/>
      <text x="${W - R + 6}" y="${y + 4}" style="fill:${r.color}">${esc(r.label)}</text>`;
  }
  const spanDays = (x1 - x0) / 864e5;
  const xl = (ms) => (spanDays > 120 ? monYear(ms) : fmtDate(isoFromMs(ms)).slice(0, 6));
  const ticks = o.xTicks || [x0, (x0 + x1) / 2, x1];
  ticks.forEach((t, i) => {
    const anchor = i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle";
    g += `<text x="${X(t)}" y="${H - 8}" text-anchor="${anchor}">${esc(xl(t))}</text>`;
  });
  g += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#DCDCDC"/>`;
  const many = o.series.length > 1;
  for (const s of o.series) {
    const sorted = s.points.slice().sort((a, b) => a.x - b.x);
    let d = "", pen = false;
    for (const p of sorted) {
      if (p.y === null || p.y === undefined) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(Number(p.y)).toFixed(1)}`;
      pen = true;
    }
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${many ? 1.4 : 1.8}" stroke-linejoin="round"/>`;
    const showDots = sorted.length <= 120;
    for (const p of sorted) {
      if (p.y === null || p.y === undefined) continue;
      const bad = p.bad;
      if (!showDots && !bad) continue;
      g += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(Number(p.y)).toFixed(1)}" r="${bad ? 3.6 : many ? 2.4 : 3}" fill="${bad ? "#B1000F" : s.color}"><title>${esc(`${s.name ? s.name + " · " : ""}${p.label || fmtDate(isoFromMs(p.x))}: ${fmtN(p.y)}${o.unit || ""}`)}</title></circle>`;
    }
  }
  for (const m of o.markers || []) {
    const x = X(m.x), y = H - B;
    g += `<path d="M${x - 5} ${y} L${x} ${y - 9} L${x + 5} ${y} Z" fill="${m.color || "#B1000F"}"><title>${esc(m.label)}</title></path>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "Chart")}">${g}</svg>`;
}

/* o: { items: [{ label, sub?, value, color, title }], unit, w, h, aria, valueFmt } */
function barChart(o) {
  const W = o.w || 600, H = o.h || 220, L = 40, R = 10, T = 18, B = o.items.some((i) => i.sub) ? 40 : 28;
  if (!o.items.length) return emptyBlock(o.emptyTitle || "No data yet", o.emptyText);
  const vals = o.items.map((i) => i.value).filter((v) => v !== null && v !== undefined);
  let y0 = Math.min(0, ...vals), y1 = Math.max(0, ...vals);
  if (o.yMax !== undefined) y1 = Math.max(y1, o.yMax);
  const step = niceStep((y1 - y0 || 1) / 4);
  y0 = Math.floor(y0 / step) * step;
  y1 = Math.ceil(y1 / step) * step || step;
  const Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const slot = (W - L - R) / o.items.length, bw = Math.min(56, slot * 0.6);
  let g = "";
  for (let v = y0; v <= y1 + 1e-9; v += step) {
    const y = Y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${Math.abs(v) < 1e-9 ? "#B8B8B8" : "#ECECEC"}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${esc(fmtN(roundTo(v, 2), 1))}</text>`;
  }
  const vf = o.valueFmt || ((v) => fmtN(v));
  o.items.forEach((it, i) => {
    const cx = L + slot * i + slot / 2;
    if (it.value !== null && it.value !== undefined) {
      const a = Y(Math.max(0, it.value)), b = Y(Math.min(0, it.value));
      g += `<rect x="${cx - bw / 2}" y="${a}" width="${bw}" height="${Math.max(1, b - a)}" fill="${it.color || "#666666"}"><title>${esc(it.title || `${it.label}: ${vf(it.value)}${o.unit || ""}`)}</title></rect>`;
      const ty = it.value >= 0 ? a - 5 : b + 13;
      g += `<text class="v" x="${cx}" y="${ty}" text-anchor="middle">${esc(vf(it.value))}</text>`;
    } else {
      g += `<text x="${cx}" y="${Y(0) - 5}" text-anchor="middle">${esc(it.missing || "n/a")}</text>`;
    }
    g += `<text x="${cx}" y="${H - B + 15}" text-anchor="middle">${esc(it.label)}</text>`;
    if (it.sub) g += `<text x="${cx}" y="${H - B + 29}" text-anchor="middle">${esc(it.sub)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "Bar chart")}">${g}</svg>`;
}
const legend = (items) => `<div class="legend">${items.map((i) => `<span><span class="swatch" style="background:${i.color}"></span>${esc(i.label)}</span>`).join("")}</div>`;

// Shared efficiency chart for one pump.
function effChart(pump, { w = 600, h = 230, xMin, xMax } = {}) {
  const T = S.settings.triggers;
  const tests = D.testsByPump[pump];
  const dates = [...new Set(tests.filter((t) => t.efficiency !== null).map((t) => t.date))].sort();
  const points = dates.map((d) => {
    const e = mean(tests.filter((t) => t.date === d && t.efficiency !== null).map((t) => Number(t.efficiency)));
    return { x: dms(d), y: e, label: fmtDate(d), bad: e < T.inspect };
  });
  const markers = tests.filter((t) => t.state === "Down").map((t) => ({ x: dms(t.date), label: `${fmtDate(t.date)}: pump down${t.note ? " (" + t.note + ")" : ""}` }));
  return lineChart({
    series: [{ name: pump, color: "#3A3A3A", points }], markers, w, h, yMin: 0, yMax: 100, xMin, xMax, unit: "%",
    band: { from: T.watch, to: 100 },
    refs: [{ y: T.inspect, color: "#6B6B6B", label: `Inspect ${T.inspect}%` }, { y: T.overhaul, color: "#B1000F", label: `Overhaul ${T.overhaul}%` }],
    aria: `${pump} volumetric efficiency by test date`, emptyTitle: "No tests yet", emptyText: "Efficiency appears here after the first volumetric test.",
  });
}
/* Part 2: pages. */

// ---------- filters ----------
function filterBar(fields, defaults) {
  const changed = fields.some((f) => String(UI[f.key] ?? "") !== String(defaults[f.key] ?? ""));
  const html = fields.map((f) => {
    const on = String(UI[f.key] ?? "") !== String(defaults[f.key] ?? "") ? " on" : "";
    if (f.type === "select") {
      return `<div class="field${f.wide ? " wide" : ""}${on}"><label for="f_${f.key}">${esc(f.label)}</label><select id="f_${f.key}" data-f="${f.key}">${f.options.map((o) => `<option value="${esc(o[0])}"${String(UI[f.key] ?? "") === String(o[0]) ? " selected" : ""}>${esc(o[1])}</option>`).join("")}</select></div>`;
    }
    return `<div class="field${on}"><label for="f_${f.key}">${esc(f.label)}</label><input type="date" id="f_${f.key}" data-f="${f.key}" value="${esc(UI[f.key] || "")}"></div>`;
  }).join("");
  return `<div class="filters">${html}${changed ? `<button class="link" type="button" data-clear>Clear filters</button>` : ""}</div>`;
}
function bindFilters(el, defaults, rerender) {
  $$("[data-f]", el).forEach((inp) => inp.addEventListener("change", () => { UI[inp.dataset.f] = inp.value; rerender(); }));
  const c = $("[data-clear]", el);
  if (c) c.onclick = () => { Object.assign(UI, defaults); rerender(); };
}
const pumpOptions = [["", "All"], ...PUMPS.map((p) => [p, p])];
function initUI(defaults) { for (const [k, v] of Object.entries(defaults)) if (!(k in UI)) UI[k] = v; }
function bindRows(el, handler) {
  $$("tr[data-open]", el).forEach((tr) => {
    tr.addEventListener("click", (e) => { if (e.target.closest("a, button")) return; handler(tr.dataset.open); });
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.target.closest("a, button")) handler(tr.dataset.open); });
  });
}
const capNote = (shown, total, what) => (total > shown ? `<p class="count-note">${shown} of ${total} ${what}. Showing the newest ${shown} – narrow the filters or export to Excel for the rest.</p>` : `<p class="count-note">${plural(total, what.replace(/s$/, ""), what)}.</p>`);

// ---------- Overview ----------
function vOverview(el) {
  const st = S.settings, T = st.triggers, P = D.pump;
  const action = PUMPS.filter((p) => P[p].needs === "action");
  const plan = PUMPS.filter((p) => P[p].needs === "plan");
  const fl = D.fleet.at(-1);
  const lr = D.latestRound;
  const downAtLatest = lr ? lr.pumps.filter((x) => x.status === "Down").length : null;
  const since = lr ? addDays(lr.date, -7) : null;
  const find7 = lr ? D.roundRows.filter((x) => x.round.date > since && x.rp.findings.length).length : 0;
  const interval = Number(st.testIntervalMonths) || 1;
  const lastTest = D.lastTestDate;
  const monthsSinceTest = lastTest ? monthsDiff(lastTest, D.today) : null;
  const overdue = lastTest && daysBetween(lastTest, D.today) / 30.44 >= interval;
  const sinceCell = (p) => {
    const x = P[p];
    if (x.monthsSince === null) return `<td></td>`;
    const cls = x.due === "overdue" ? "cell-red" : x.due === "due" ? "cell-amber" : "";
    return `<td class="num nowrap ${cls}">${plural(x.monthsSince, "month")}</td>`;
  };
  const rows = PUMPS.map((p) => {
    const x = P[p], v = x.vib;
    const vibCell = v.status ? `${v.worstVel !== null ? fmtN(v.worstVel) + " mm/s " : ""}${badge(v.status, vibLevel(v.status))}<span class="sec">${v.lv.source === "Round" ? fmtDT(v.lv.date, v.lv.time) : "Route report, undated"}</span>` : `<span class="muted">No readings</span>`;
    const rnd = x.atRound ? `<span class="st ${x.atRound.status === "Running" ? "up" : x.atRound.status === "Standby" ? "stand" : "dn"}">${esc(x.atRound.status)}</span><span class="sec">${fmtDT(x.atRound.date, x.atRound.time)}</span>` : `<span class="muted">No rounds yet</span>`;
    return `<tr class="click${x.needs === "action" ? " flag" : ""}" tabindex="0" data-open="${p}">
      <td>${plate(p)}</td>
      <td class="nowrap">${fmtDate(x.last)}</td>
      <td class="num">${x.eff !== null ? badge(fmtE(x.eff) + "%", effLevel(x.eff)) : ""}</td>
      <td class="num">${x.change !== null ? fmtSigned(x.change) : ""}</td>
      <td class="nowrap">${esc(x.forecastText === "Need 2 tests" && x.eff === null ? "" : x.forecastText)}</td>
      ${sinceCell(p)}
      <td>${badge(x.decision, x.level)}</td>
      <td>${vibCell}</td>
      <td>${rnd}</td></tr>`;
  }).join("");
  const recent = D.roundRows.filter((x) => x.rp.findings.length).slice(0, 8);
  const fleetItems = D.fleet.map((f, i) => ({ label: monYear(dms(f.date)), value: Math.round(f.pct), color: i === D.fleet.length - 1 ? "#B1000F" : "#666666", title: `${fmtDate(f.date)}: ${fmtN(f.bph)} of ${st.ratedFlow * PUMPS.length} BPH (${fmtN(f.pct)}%)` }));
  el.innerHTML = `
    <div class="page-head"><div><h2>Overview</h2><p>Decisions as of ${fmtDate(D.today)}, worked out from the volumetric tests, rounds and vibration readings.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button>${canEdit() ? `<a class="btn primary" href="#/test/new">Log a volumetric test</a>` : ""}</div></div>
    ${overdue ? `<div class="notice bad"><span>The last volumetric test was on <b>${fmtDate(lastTest)}</b>, ${plural(monthsSinceTest, "month")} ago. The RCM worksheet sets a test every ${interval === 1 ? "month" : interval + " months"}.</span>${canEdit() ? `<a class="btn" href="#/test/new">Log a test</a>` : ""}</div>` : ""}
    <div class="kpis">
      <div><b class="${action.length ? "alert" : ""}">${action.length}</b><span>Pumps needing action now</span></div>
      <div><b>${plan.length}</b><span>Pumps to plan or watch</span></div>
      <div><b class="${fl && fl.pct < T.inspect ? "alert" : ""}">${fl ? Math.round(fl.pct) + "%" : "–"}</b><span>${fl ? `Fleet capacity on ${fmtDate(fl.date)} (${fmtN(fl.bph)} of ${st.ratedFlow * PUMPS.length} BPH)` : "Fleet capacity at the latest test"}</span></div>
      <div><b class="${downAtLatest ? "alert" : ""} ${lr ? "" : "txt"}">${lr ? downAtLatest : "No rounds yet"}</b><span>Pumps down at the latest round</span></div>
      <div><b class="${find7 ? "alert" : ""}">${find7}</b><span>Pump checks with findings, last 7 days</span></div>
    </div>
    <div class="panel"><h3>Decision by pump</h3>
      <p class="sub">One decision per pump, first matching rule wins: down, repair below ${T.afterRepair}%, overhaul below ${T.overhaul}%, inspect below ${T.inspect}%, test now, plan within 91 days, watch below ${T.watch}%. "Since last test" turns amber after ${plural(interval, "month")} and red after ${plural(2 * interval, "month")}.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pump</th><th>Last test</th><th class="num">Efficiency</th><th class="num">Points per month</th><th>Forecast to ${T.inspect}%</th><th class="num">Since test</th><th>Decision</th><th>Vibration</th><th>Latest round</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">Forecast = a straight line between the last two tests, redrawn with every new test (ISO 13381-1). Use it to decide when to test or plan, not as a prediction. For every pump showing Act, Test now or Plan, raise a proactive SAP notification.</p>
    </div>
    <div class="grid2">
      <div class="panel"><h3>Fleet capacity at each test</h3><p class="sub">Total flow of the five pumps as a share of ${st.ratedFlow * PUMPS.length} BPH (${PUMPS.length} × ${st.ratedFlow}). Each pump counts at its latest test on or before the date; a pump that is down counts as zero.</p>
        ${barChart({ items: fleetItems, unit: "%", yMax: 100, aria: "Fleet capacity at each test date", valueFmt: (v) => v + "%" })}</div>
      <div class="panel"><h3>Latest round findings</h3><p class="sub">Pump checks with something abnormal, newest first. Report each one or raise it in SAP.</p>
        ${recent.length ? `<ul class="findings">${recent.map((x) => `<li>${plate(x.rp.pump)}<span><b>${esc(x.rp.findings.map((f) => f.t).join("; "))}</b><br><span class="small muted">${fmtDT(x.round.date, x.round.time)}</span></span></li>`).join("")}</ul>` : lr ? emptyBlock("No findings", "The rounds found nothing abnormal.") : emptyBlock("No rounds yet", canEdit() ? "Log the first round from the paper sheet." : "Rounds appear here once they are typed in.")}
      </div>
    </div>`;
  bindRows(el, (p) => { location.hash = `#/pumps/${p}`; });
  $("#exp", el).onclick = () => exportOverview();
}

// ---------- Efficiency trends ----------
function vTrends(el) {
  const T = S.settings.triggers, P = D.pump;
  const allDates = S.tests.map((t) => dms(t.date));
  const xMin = allDates.length ? Math.min(...allDates) - 30 * 864e5 : undefined;
  const xMax = allDates.length ? Math.max(Math.max(...allDates), dms(D.today)) + 30 * 864e5 : undefined;
  const cards = PUMPS.map((p) => {
    const x = P[p];
    const sub = x.eff === null ? "No efficiency reading yet." : `Latest ${fmtE(x.eff)}% on ${fmtDate(x.last)}${x.change !== null ? ` · ${fmtSigned(x.change)} points a month` : ""}${x.forecastMs ? ` · reaches ${T.inspect}% ${x.forecastMs < dms(D.today) ? "since" : "by"} ${monYear(x.forecastMs)}` : ""}${x.downAfter ? " · down since the last test" : ""}.`;
    return `<div class="panel"><h3>${plate(p)} ${badge(x.decision, x.level)}</h3><p class="sub">${esc(sub)}</p>${effChart(p, { xMin, xMax })}</div>`;
  });
  // Wear rate between consecutive tests, per pump.
  const intervals = [];
  for (const p of PUMPS) {
    const ts = D.testsByPump[p];
    const dates = [...new Set(ts.filter((t) => t.efficiency !== null).map((t) => t.date))].sort();
    for (let i = 1; i < dates.length; i++) {
      const a = mean(ts.filter((t) => t.date === dates[i - 1] && t.efficiency !== null).map((t) => Number(t.efficiency)));
      const b = mean(ts.filter((t) => t.date === dates[i] && t.efficiency !== null).map((t) => Number(t.efficiency)));
      intervals.push({ p, from: dates[i - 1], to: dates[i], a, b, rate: roundTo((b - a) / (daysBetween(dates[i - 1], dates[i]) / 30.44), 1) });
    }
  }
  const wear = barChart({
    items: PUMPS.map((p) => ({ label: p, value: P[p].change, color: P[p].change !== null && P[p].change < 0 ? "#B1000F" : "#666666", missing: "1 test" })),
    unit: " points a month", aria: "Change in efficiency per month between the last two tests", valueFmt: fmtSigned,
  });
  el.innerHTML = `
    <div class="page-head"><div><h2>Efficiency trends</h2><p>One chart per pump on the same scale. Green band = ${T.watch}% and above, grey dashed line = inspect trigger, red dashed line = overhaul trigger, red triangle = pump down at a test.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button></div></div>
    <div class="grid2 even">${cards.join("")}
      <div class="panel"><h3>Wear rate between the last two tests</h3><p class="sub">Points of efficiency gained or lost per month. Below zero = losing efficiency.</p>${wear}</div>
    </div>
    <div class="panel"><h3>Every interval between tests</h3><p class="sub">Change in efficiency between consecutive tests of the same pump, newest first.</p>
      ${intervals.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pump</th><th>From</th><th>To</th><th class="num">Efficiency before (%)</th><th class="num">Efficiency after (%)</th><th class="num">Points per month</th></tr></thead><tbody>
      ${intervals.sort((a, b) => b.to.localeCompare(a.to) || a.p.localeCompare(b.p)).map((i) => `<tr><td>${plate(i.p)}</td><td class="nowrap">${fmtDate(i.from)}</td><td class="nowrap">${fmtDate(i.to)}</td><td class="num">${fmtE(i.a)}</td><td class="num">${fmtE(i.b)}</td><td class="num ${i.rate < 0 ? "red" : ""}">${fmtSigned(i.rate)}</td></tr>`).join("")}
      </tbody></table></div>` : emptyBlock("Not enough tests", "A pump needs two tests before a wear rate can be worked out.")}</div>`;
  $("#exp", el).onclick = () => xlsxDownload(`Efficiency trends as of ${ddmmyyyy(D.today)}.xlsx`, [{
    name: "Wear rate", cols: [
      { h: "Pump", w: 10, v: (r) => r.p }, { h: "From", w: 13, t: "date", v: (r) => r.from }, { h: "To", w: 13, t: "date", v: (r) => r.to },
      { h: "Efficiency before (%)", w: 14, t: "num", v: (r) => roundTo(r.a, 1) }, { h: "Efficiency after (%)", w: 14, t: "num", v: (r) => roundTo(r.b, 1) }, { h: "Points per month", w: 12, t: "num", v: (r) => r.rate },
    ], rows: intervals,
  }]);
}

// ---------- Volumetric tests ----------
function prevEffOf(t) {
  const ts = D.testsByPump[t.pump].filter((x) => x.date < t.date && x.efficiency !== null);
  const d = ts.map((x) => x.date).at(-1);
  if (!d) return null;
  return { date: d, eff: mean(ts.filter((x) => x.date === d).map((x) => Number(x.efficiency))) };
}
function testRows() {
  const f = UI;
  return S.tests.filter((t) => (!f.pump || t.pump === f.pump) && (!f.type || t.reading_type === f.type) && (!f.from || t.date >= f.from) && (!f.to || t.date <= f.to))
    .slice().sort((a, b) => b.date.localeCompare(a.date) || a.pump.localeCompare(b.pump));
}
function vTests(el) {
  const defaults = { pump: "", type: "", from: "", to: "" };
  initUI(defaults);
  const rows = testRows();
  const shown = rows.slice(0, 300);
  const body = shown.map((t) => {
    const pe = t.efficiency !== null ? prevEffOf(t) : null;
    const ch = pe ? roundTo((t.efficiency - pe.eff) / (daysBetween(pe.date, t.date) / 30.44), 1) : null;
    const s = testStatus(t);
    return `<tr class="click${statusLevel(s) === "act" ? " flag" : ""}" tabindex="0" data-open="${t.id}">
      <td class="nowrap">${fmtDate(t.date)}</td><td>${plate(t.pump)}</td><td>${esc(t.state)}</td>
      <td class="num">${fmtN(t.flow_bph)}</td><td class="num">${t.flow_bph !== null ? fmtN(t.flow_bph * 24) : ""}</td>
      <td class="num">${t.efficiency !== null ? badge(fmtE(t.efficiency) + "%", effLevel(t.efficiency)) : ""}</td>
      <td class="num">${fmtSigned(ch)}</td><td>${esc(t.reading_type)}</td>
      <td class="num ${t.bearing_temp > S.settings.triggers.bearingMax ? "cell-red" : ""}">${fmtN(t.bearing_temp)}</td><td class="num">${fmtN(t.dampener_psi)}</td>
      <td>${s ? badge(s, statusLevel(s)) : ""}</td><td class="long">${esc(t.note)}</td></tr>`;
  }).join("");
  el.innerHTML = `
    <div class="page-head"><div><h2>Volumetric tests</h2><p>Every test, newest first. Efficiency = flow ÷ ${S.settings.ratedFlow} BPH × 100.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button><button class="btn" type="button" id="prt">Print blank sheet</button>${canEdit() ? `<a class="btn primary" href="#/test/new">Log a volumetric test</a>` : ""}</div></div>
    ${filterBar([
      { key: "pump", label: "Pump", type: "select", options: pumpOptions },
      { key: "type", label: "Reading type", type: "select", options: [["", "All"], ...S.settings.lists.readingType.map((x) => [x, x])] },
      { key: "from", label: "From" }, { key: "to", label: "To" },
    ], defaults)}
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Pump</th><th>State</th><th class="num">Flow (BPH)</th><th class="num">Flow (BPD)</th><th class="num">Efficiency</th><th class="num">Change per month</th><th>Reading type</th><th class="num">Bearing (°C)</th><th class="num">Dampener (psi)</th><th>Status</th><th>Note</th></tr></thead><tbody>${body}</tbody></table></div>
      ${capNote(shown.length, rows.length, "tests")}` : emptyBlock(S.tests.length ? "No tests match the filters" : "No tests yet", S.tests.length ? "Clear the filters to see every test." : "Log the first volumetric test from the paper sheet.")}
    <p class="note muted small">Change per month compares each reading with the same pump's previous test. Status uses the trigger levels in Settings.</p>`;
  bindFilters(el, defaults, () => vTests(el));
  bindRows(el, (id) => openTest(Number(id)));
  $("#exp", el).onclick = () => xlsxDownload(fileName("Volumetric tests", UI.from, UI.to), [testSheet(rows.slice().reverse())]);
  $("#prt", el).onclick = printTestSheet;
}
function openTest(id) {
  const t = S.tests.find((x) => x.id === id);
  if (!t) return;
  const s = testStatus(t);
  const rowsDl = [
    ["Date", fmtDate(t.date)], ["Pump", t.pump], ["State", t.state], ["Flow (BPH)", fmtN(t.flow_bph)], ["Flow (BPD)", t.flow_bph !== null ? fmtN(t.flow_bph * 24) : ""],
    ["Efficiency", t.efficiency !== null ? fmtE(t.efficiency) + "%" : ""], ["Reading type", t.reading_type], ["Bearing housing", t.bearing_temp !== null ? fmtN(t.bearing_temp) + " °C" : ""],
    ["Dampener pre-charge", t.dampener_psi !== null ? fmtN(t.dampener_psi) + " psi" : ""], ["Status", s], ["Note", t.note],
  ].filter((r) => r[1] !== "" && r[1] !== null && r[1] !== undefined);
  const d = openDlg({
    title: `${t.pump} volumetric test, ${fmtDate(t.date)}`, cls: "narrow",
    body: `<dl class="dl">${rowsDl.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`,
    foot: canEdit() ? `<button class="btn danger" type="button" id="del">Delete</button><div class="right"><button class="btn primary" type="button" id="edit">Edit</button></div>` : "",
  });
  if (!canEdit()) return;
  $("#del", d).onclick = async () => {
    if (!confirm(`Delete the ${t.pump} test of ${fmtDate(t.date)}? This can't be undone.`)) return;
    try { busy(true); await api("DELETE", `/api/tests/${t.id}`); S.tests = S.tests.filter((x) => x.id !== t.id); index(); d.close(); render(); toast(`Deleted the ${t.pump} test of ${fmtDate(t.date)}`); }
    catch (e) { toast(e.message); } finally { busy(false); }
  };
  $("#edit", d).onclick = () => editTest(t);
}
function editTest(t) {
  const L = S.settings.lists;
  const opt = (list, v) => list.map((x) => `<option${x === v ? " selected" : ""}>${esc(x)}</option>`).join("");
  const d = openDlg({
    title: `Edit the ${t.pump} test`, cls: "narrow",
    body: `<form id="et" class="fgrid" autocomplete="off" novalidate>
      <div class="field"><label for="etDate">Date <span class="req">*</span></label><input type="date" id="etDate" value="${esc(t.date)}"></div>
      <div class="field"><label for="etState">State</label><select id="etState">${opt(L.testState, t.state)}</select></div>
      <div class="field"><label for="etFlow">Flow, LACT unit (BPH)</label><input type="number" step="any" id="etFlow" value="${esc(t.flow_bph ?? "")}"></div>
      <div class="field"><label for="etType">Reading type</label><select id="etType">${opt(L.readingType, t.reading_type)}</select></div>
      <div class="field"><label for="etBear">Bearing housing (°C)</label><input type="number" step="any" id="etBear" value="${esc(t.bearing_temp ?? "")}"></div>
      <div class="field"><label for="etDamp">Dampener pre-charge (psi)</label><input type="number" step="any" id="etDamp" value="${esc(t.dampener_psi ?? "")}"></div>
      <div class="field span-all"><label for="etNote">Note</label><input type="text" id="etNote" value="${esc(t.note ?? "")}"></div>
      <p class="form-err span-all" id="etErr" role="alert"></p></form>`,
    foot: `<span></span><div class="right"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="button" id="save">Save test</button></div>`,
  });
  $("#cancel", d).onclick = () => d.close();
  $("#save", d).onclick = async () => {
    const body = { date: $("#etDate").value, state: $("#etState").value, flow_bph: $("#etFlow").value, reading_type: $("#etType").value, bearing_temp: $("#etBear").value, dampener_psi: $("#etDamp").value, note: $("#etNote").value };
    const btns = $$("button", d); btns.forEach((b) => (b.disabled = true));
    try {
      const saved = await api("PUT", `/api/tests/${t.id}`, body);
      S.tests = S.tests.map((x) => (x.id === saved.id ? saved : x)); index(); d.close(); render();
      toast(`Saved the ${saved.pump} test of ${fmtDate(saved.date)}`);
    } catch (e) { $("#etErr").textContent = e.message; } finally { btns.forEach((b) => (b.disabled = false)); }
  };
}

// ---------- Daily checks ----------
function vChecks(el) {
  const st = S.settings, T = st.triggers;
  const lr = D.latestRound;
  const end = lr ? lr.date : D.today;
  const defaults = { pump: "", from: addDays(end, -59), to: end };
  initUI(defaults);
  const inRange = (d) => (!UI.from || d >= UI.from) && (!UI.to || d <= UI.to);
  const rounds = S.rounds.filter((r) => inRange(r.date));
  const pumpsShown = UI.pump ? [UI.pump] : PUMPS;
  const since = lr ? addDays(lr.date, -7) : null;
  const rounds7 = lr ? S.rounds.filter((r) => r.date > since).length : 0;
  const find7 = lr ? D.roundRows.filter((x) => x.round.date > since && x.rp.findings.length).length : 0;
  const downNow = lr ? lr.pumps.filter((x) => x.status === "Down").map((x) => x.pump) : [];
  const per = Number(st.roundsPerDay) || 2;
  const series = (key) => pumpsShown.map((p) => ({
    name: p, color: PCOL[p],
    points: rounds.map((r) => { const rp = r.pumps.find((x) => x.pump === p); return rp && rp.status === "Running" && rp[key] !== null && rp[key] !== undefined ? { x: dms(r.date) + (r.time ? (Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(3))) * 6e4 : 0), y: Number(rp[key]), label: fmtDT(r.date, r.time), bad: key === "bearing_temp" && Number(rp[key]) > T.bearingMax } : null; }).filter(Boolean),
  }));
  const chartRange = { xMin: UI.from ? dms(UI.from) : undefined, xMax: UI.to ? dms(UI.to) + 864e5 : undefined };
  const leg = legend(pumpsShown.map((p) => ({ label: p, color: PCOL[p] })));
  // Pump x check matrix, last 30 days to the To date
  const mEnd = UI.to || end, mStart = addDays(mEnd, -29);
  const mRows = D.roundRows.filter((x) => x.round.date >= mStart && x.round.date <= mEnd);
  const matrix = pumpsShown.map((p) => {
    const cells = FINDING_KINDS.map(([k]) => mRows.filter((x) => x.rp.pump === p && x.rp.findings.some((f) => f.k === k)).length);
    return `<tr><td>${plate(p)}</td>${cells.map((n) => `<td class="c ${n >= 3 ? "cell-red" : n > 0 ? "cell-amber" : ""}">${n || ""}</td>`).join("")}</tr>`;
  }).join("");
  const list = rounds.slice(0, 300);
  const rlist = list.map((r) => {
    const pumps = r.pumps.filter((x) => pumpsShown.includes(x.pump));
    const f = pumps.flatMap((x) => x.findings.map((y) => `${x.pump}: ${y.t}`));
    const n = (s) => pumps.filter((x) => x.status === s).length;
    return `<tr class="click${f.length ? " flag" : ""}" tabindex="0" data-open="${r.id}"><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(r.time)}</td><td>${esc(r.recorded_by)}</td>
      <td class="num">${n("Running")}</td><td class="num">${n("Standby")}</td><td class="num ${n("Down") ? "red" : ""}">${n("Down")}</td>
      <td class="long">${f.length ? `<b>${f.length}</b> · ${esc(f.slice(0, 4).join("; "))}${f.length > 4 ? "; …" : ""}` : `<span class="muted">None</span>`}</td></tr>`;
  }).join("");
  el.innerHTML = `
    <div class="page-head"><div><h2>Daily checks</h2><p>The twice-daily rounds: operator checks, condition monitoring and vibration. Charts show the dates in the filter; the KPIs cover the 7 days to the latest round.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button><button class="btn" type="button" id="prt">Print blank sheet</button>${canEdit() ? `<a class="btn primary" href="#/round/new">Log a round</a>` : ""}</div></div>
    ${filterBar([{ key: "pump", label: "Pump", type: "select", options: pumpOptions }, { key: "from", label: "From" }, { key: "to", label: "To" }], defaults)}
    <div class="kpis">
      <div><b class="txt">${lr ? fmtDT(lr.date, lr.time) : "No rounds yet"}</b><span>Latest round</span></div>
      <div><b class="${lr && rounds7 < 7 * per ? "alert" : ""}">${rounds7}</b><span>Rounds in the 7 days to the latest round (${7 * per} expected)</span></div>
      <div><b class="${find7 ? "alert" : ""}">${find7}</b><span>Pump checks with findings, same 7 days</span></div>
      <div><b class="${downNow.length ? "alert" : ""}">${downNow.length}</b><span>${downNow.length ? "Down at the latest round: " + esc(downNow.join(", ")) : "Pumps down at the latest round"}</span></div>
    </div>
    ${S.rounds.length ? `
    <div class="panel"><h3>Findings by pump and check</h3><p class="sub">Pump checks with each finding, ${fmtDate(mStart)} to ${fmtDate(mEnd)}. Amber = 1 or 2, red = 3 or more.</p>
      <div class="tbl-wrap"><table class="mini matrix"><thead><tr><th>Pump</th>${FINDING_KINDS.map(([, h]) => `<th class="c">${esc(h)}</th>`).join("")}</tr></thead><tbody>${matrix}</tbody></table></div></div>
    <div class="grid2 even">
      <div class="panel"><h3>Bearing housing temperature</h3><p class="sub">Running pumps at each round, °C. Red dots are above the ${T.bearingMax} °C limit.</p>
        ${lineChart({ series: series("bearing_temp"), ...chartRange, refs: [{ y: T.bearingMax, color: "#B1000F", label: `Limit ${T.bearingMax} °C` }], unit: " °C", aria: "Bearing housing temperature by round", emptyTitle: "No readings in this period" })}${leg}</div>
      <div class="panel"><h3>Discharge pressure</h3><p class="sub">Running pumps at each round, psig.</p>${lineChart({ series: series("discharge"), ...chartRange, unit: " psig", aria: "Discharge pressure by round", emptyTitle: "No readings in this period" })}${leg}</div>
    </div>
    <div class="grid2 even">
      <div class="panel"><h3>Suction pressure</h3><p class="sub">Running pumps at each round, psig. A falling suction pressure can point to a blocked strainer.</p>${lineChart({ series: series("suction"), ...chartRange, unit: " psig", aria: "Suction pressure by round", emptyTitle: "No readings in this period" })}${leg}</div>
      <div class="panel"><h3>Latest round</h3><p class="sub">${fmtDT(lr.date, lr.time)}${lr.recorded_by ? ", recorded by " + esc(lr.recorded_by) : ""}.</p>
        <table class="mini"><thead><tr><th>Pump</th><th>Status</th><th class="num">Disch. (psig)</th><th class="num">Bearing (°C)</th><th>Findings</th></tr></thead><tbody>
        ${PUMPS.map((p) => lr.pumps.find((x) => x.pump === p)).filter(Boolean).map((x) => `<tr><td>${plate(x.pump)}</td><td><span class="st ${stClass(x.status)}">${esc(x.status)}</span></td><td class="num">${fmtN(x.discharge)}</td><td class="num ${x.bearing_temp > T.bearingMax ? "cell-red" : ""}">${fmtN(x.bearing_temp)}</td><td>${esc(x.findings.map((f) => f.t).join("; "))}</td></tr>`).join("")}</tbody></table></div>
    </div>
    <div class="panel"><h3>Rounds</h3><p class="sub">Newest first. Open a round to see every reading, or to correct it.</p>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Time</th><th>Recorded by</th><th class="num">Running</th><th class="num">Standby</th><th class="num">Down</th><th>Findings</th></tr></thead><tbody>${rlist}</tbody></table></div>${capNote(list.length, rounds.length, "rounds")}` : emptyBlock("No rounds in this period", "Change the dates to see other rounds.")}
    </div>` : `<div class="panel">${emptyBlock("No rounds yet", canEdit() ? "Print a blank round sheet for the pumps, then type each completed sheet in here." : "Rounds appear here once maintenance types them in.")}</div>`}`;
  bindFilters(el, defaults, () => vChecks(el));
  bindRows(el, (id) => openRound(Number(id)));
  $("#prt", el).onclick = printRoundSheet;
  $("#exp", el).onclick = () => {
    const rr = D.roundRows.filter((x) => inRange(x.round.date) && pumpsShown.includes(x.rp.pump)).sort(byRoundAsc);
    xlsxDownload(fileName("Daily checks", UI.from, UI.to), [roundSheet(rr), vibSheet(rr)]);
  };
}
function openRound(id) {
  const r = S.rounds.find((x) => x.id === id);
  if (!r) return;
  const L = S.settings.lists;
  const rows = PUMPS.map((p) => r.pumps.find((x) => x.pump === p)).filter(Boolean);
  const checks = `<div class="tbl-wrap"><table class="mini"><thead><tr><th>Pump</th><th>Status</th><th class="num">Disch.</th><th class="num">Suct.</th><th>Oil</th><th>Packing</th><th>Belts</th><th>Noise</th><th class="num">Bearing</th><th>Dampener</th><th>Leaks</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${plate(x.pump, false)}</td><td>${esc(x.status)}</td><td class="num">${fmtN(x.discharge)}</td><td class="num">${fmtN(x.suction)}</td><td>${esc(x.oil)}</td><td>${esc(x.packing)}</td><td>${esc(x.belts)}</td><td>${esc(x.noise)}</td><td class="num ${x.bearing_temp > S.settings.triggers.bearingMax ? "cell-red" : ""}">${fmtN(x.bearing_temp)}</td><td>${esc(x.dampener)}</td><td>${esc(x.other_leaks)}</td></tr>`).join("")}</tbody></table></div>`;
  const vib = rows.filter((x) => x.vib && x.vib.length);
  const vtab = vib.length ? `<h4 style="margin:16px 0 6px">Vibration</h4><div class="tbl-wrap"><table class="mini"><thead><tr><th>Pump</th><th>Point</th><th class="num">Vel V</th><th class="num">Vel H</th><th class="num">Vel A</th><th class="num">Acc V</th><th class="num">Acc H</th><th>Status</th></tr></thead><tbody>
    ${vib.flatMap((x) => L.points.map((pt) => x.vib.find((v) => v.point === pt)).filter(Boolean).map((v) => { const s = pointStatus(v); return `<tr><td>${esc(x.pump)}</td><td>${esc(v.point)}</td><td class="num">${fmtV(v.vel_v)}</td><td class="num">${fmtV(v.vel_h)}</td><td class="num">${fmtV(v.vel_a)}</td><td class="num">${fmtV(v.acc_v, 2)}</td><td class="num">${fmtV(v.acc_h, 2)}</td><td>${s.status ? badge(s.status, vibLevel(s.status)) : ""}</td></tr>`; })).join("")}</tbody></table></div>` : "";
  const f = rows.flatMap((x) => x.findings.map((y) => `<li>${plate(x.pump, false)}<span>${esc(y.t)}</span></li>`));
  const rem = rows.filter((x) => x.remarks).map((x) => `<li>${plate(x.pump, false)}<span>${esc(x.remarks)}</span></li>`);
  const d = openDlg({
    title: `Round of ${fmtDT(r.date, r.time)}`, cls: "wide",
    body: `<p class="small muted" style="margin:0 0 10px">${r.recorded_by ? "Recorded by " + esc(r.recorded_by) + ". " : ""}Pressures in psig, bearing in °C, velocity in mm/s RMS, acceleration in g.</p>
      ${f.length ? `<ul class="findings" style="margin-bottom:12px">${f.join("")}</ul>` : `<p class="small" style="margin:0 0 12px">No findings.</p>`}
      ${checks}${vtab}${rem.length ? `<h4 style="margin:16px 0 6px">Remarks</h4><ul class="findings">${rem.join("")}</ul>` : ""}`,
    foot: canEdit() ? `<button class="btn danger" type="button" id="del">Delete</button><div class="right"><a class="btn primary" href="#/round/${r.id}">Edit</a></div>` : "",
  });
  if (!canEdit()) return;
  $("#del", d).onclick = async () => {
    if (!confirm(`Delete the round of ${fmtDT(r.date, r.time)}? This can't be undone.`)) return;
    try { busy(true); await api("DELETE", `/api/rounds/${r.id}`); S.rounds = S.rounds.filter((x) => x.id !== r.id); index(); d.close(); render(); toast(`Deleted the round of ${fmtDT(r.date, r.time)}`); }
    catch (e) { toast(e.message); } finally { busy(false); }
  };
}

// ---------- Vibration ----------
function vVibration(el) {
  const V = S.settings.vibration, L = S.settings.lists;
  const defaults = { pump: "" };
  initUI(defaults);
  const pumpsShown = UI.pump ? [UI.pump] : PUMPS;
  const latestRows = [];
  for (const p of pumpsShown) {
    const lv = latestVib(p);
    if (!lv) continue;
    for (const pt of L.points) {
      const v = lv.readings.find((x) => x.point === pt);
      if (v) latestRows.push({ p, v, s: pointStatus(v), lv });
    }
  }
  const maxVel = Math.max(1, ...latestRows.map((r) => r.s.vel || 0));
  const lrows = latestRows.map(({ p, v, s, lv }) => `<tr class="${s.status === "Act" ? "flag" : ""}"><td>${plate(p)}</td><td>${esc(v.point)}</td>
    <td class="num">${fmtV(v.vel_v)}</td><td class="num">${fmtV(v.vel_h)}</td><td class="num">${fmtV(v.vel_a)}</td><td class="num">${fmtV(v.acc_v, 2)}</td><td class="num">${fmtV(v.acc_h, 2)}</td>
    <td class="num nowrap"><span class="bar ${s.status === "Act" ? "" : s.status === "Watch" ? "o" : "g"}" style="width:${Math.round(((s.vel || 0) / maxVel) * 50)}px"></span>${fmtV(s.vel)}</td>
    <td>${s.status ? badge(s.status, vibLevel(s.status)) : ""}</td><td class="nowrap">${lv.source === "Round" ? fmtDT(lv.date, lv.time) : `<span class="muted">Route report, date not recorded</span>`}</td></tr>`).join("");
  // Worst velocity per pump at each dated round
  const series = pumpsShown.map((p) => ({
    name: p, color: PCOL[p],
    points: S.rounds.map((r) => { const rp = r.pumps.find((x) => x.pump === p); if (!rp || !rp.vib || !rp.vib.length) return null; const w = maxOf(rp.vib.map((v) => pointStatus(v).vel)); return w === null ? null : { x: dms(r.date) + (r.time ? (Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(3))) * 6e4 : 0), y: w, label: fmtDT(r.date, r.time), bad: V.velWatch !== null && w >= V.velWatch }; }).filter(Boolean),
  }));
  const refs = [];
  if (V.velWatch !== null) refs.push({ y: V.velWatch, color: "#B8860B", label: `Watch ${V.velWatch}` });
  if (V.velAct !== null) refs.push({ y: V.velAct, color: "#B1000F", label: `Act ${V.velAct}` });
  const all = (p) => [...S.routeVib.filter((v) => v.pump === p), ...S.rounds.flatMap((r) => r.pumps.filter((x) => x.pump === p).flatMap((x) => x.vib || []))];
  const mm = pumpsShown.map((p) => {
    const a = all(p).map(pointStatus);
    return `<tr><td>${plate(p)}</td><td class="num">${fmtV(minOf(a.map((x) => x.vel)))}</td><td class="num">${fmtV(maxOf(a.map((x) => x.vel)))}</td><td class="num">${fmtV(minOf(a.map((x) => x.acc)), 2)}</td><td class="num">${fmtV(maxOf(a.map((x) => x.acc)), 2)}</td></tr>`;
  }).join("");
  el.innerHTML = `
    <div class="page-head"><div><h2>Vibration</h2><p>Readings taken on the twice-daily rounds, plus the earlier condition monitoring route report. Velocity in mm/s RMS, acceleration in g.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button></div></div>
    ${filterBar([{ key: "pump", label: "Pump", type: "select", options: pumpOptions }], defaults)}
    <div class="panel"><h3>Latest reading by measuring point</h3><p class="sub">Each pump's newest readings. Status uses the worst direction at each point: Watch from ${fmtN(V.velWatch)} mm/s, Act from ${fmtN(V.velAct)} mm/s${V.accWatch !== null || V.accAct !== null ? `; acceleration Watch from ${fmtN(V.accWatch, 2)} g, Act from ${fmtN(V.accAct, 2)} g` : "; no acceleration limits set"}.</p>
      ${latestRows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pump</th><th>Measuring point</th><th class="num">Vel V</th><th class="num">Vel H</th><th class="num">Vel A</th><th class="num">Acc V</th><th class="num">Acc H</th><th class="num">Worst velocity</th><th>Status</th><th>Reading</th></tr></thead><tbody>${lrows}</tbody></table></div>` : emptyBlock("No vibration readings yet", "Readings typed in with each round appear here.")}</div>
    <div class="grid2">
      <div class="panel"><h3>Worst velocity at each round</h3><p class="sub">Highest velocity across all points of the pump, mm/s RMS. Undated route-report readings are not on this chart.</p>
        ${lineChart({ series, refs, yMin: 0, unit: " mm/s", aria: "Worst vibration velocity per pump by round", emptyTitle: "No dated readings yet", emptyText: "Vibration typed in with each round is charted here." })}${legend(pumpsShown.map((p) => ({ label: p, color: PCOL[p] })))}</div>
      <div class="panel"><h3>Minimum and maximum by pump</h3><p class="sub">All readings, dated and undated. Uses the worst direction at each point.</p>
        <table class="mini"><thead><tr><th>Pump</th><th class="num">Vel. min (mm/s)</th><th class="num">Vel. max (mm/s)</th><th class="num">Acc. min (g)</th><th class="num">Acc. max (g)</th></tr></thead><tbody>${mm}</tbody></table></div>
    </div>
    <p class="note muted small">Velocity limits follow ISO 20816-3 for machines of 15–300 kW on a flexible foundation (as commonly quoted; confirm against the standard). The standard covers the motor and gearbox; trend the reciprocating pump end against its own baseline. ISO gives no overall acceleration limit, so set one in Settings from the pumps' baseline.</p>`;
  bindFilters(el, defaults, () => vVibration(el));
  $("#exp", el).onclick = () => {
    const rr = D.roundRows.filter((x) => pumpsShown.includes(x.rp.pump)).sort(byRoundAsc);
    const route = S.routeVib.filter((v) => pumpsShown.includes(v.pump));
    xlsxDownload(`Vibration as of ${ddmmyyyy(D.today)}.xlsx`, [vibSheet(rr, route)]);
  };
}

// ---------- Pumps ----------
function stClass(s) { return s === "Running" ? "up" : s === "Standby" ? "stand" : s === "Down" ? "dn" : ""; }
function vPumps(el, r) {
  if (r.arg) return vPump(el, r);
  const P = D.pump;
  el.innerHTML = `<div class="page-head"><div><h2>Pumps</h2><p>Crude shipping pumps at Ogbele flowstation. ${esc(S.settings.pumpSpec || "")}.</p></div></div>
    <div class="pump-cards">${PUMPS.map((p) => {
      const x = P[p];
      return `<a class="pump-card" href="#/pumps/${p}"><div><span class="plate lg">${p}</span></div>
        <div>${x.atRound ? `<span class="st ${stClass(x.atRound.status)}">${esc(x.atRound.status)}</span>` : `<span class="st">No rounds yet</span>`}</div>
        <div><span class="big">${x.eff !== null ? fmtE(x.eff) + "%" : "–"}</span><br><span class="small muted">${x.last ? "Efficiency on " + fmtDate(x.last) : "No efficiency test yet"}</span></div>
        <div>${badge(x.decision, x.level)}</div>
        <div class="small muted">Vibration: ${x.vib.status ? `${fmtN(x.vib.worstVel)} mm/s, ${esc(x.vib.status)}` : "no readings"}</div></a>`;
    }).join("")}</div>`;
}
function vPump(el, r) {
  const p = r.arg;
  if (!PUMPS.includes(p)) { el.innerHTML = emptyBlock("Pump not found", "Pick a pump from the list."); return; }
  const x = D.pump[p], T = S.settings.triggers, L = S.settings.lists;
  const tab = r.q.get("tab") || "tests";
  const tabs = [["tests", `Tests (${D.testsByPump[p].length})`], ["rounds", `Rounds (${D.roundRows.filter((y) => y.rp.pump === p).length})`], ["vibration", "Vibration"], ["rcm", `RCM tasks (${S.rcm.length})`]];
  let body = "";
  if (tab === "tests") {
    const ts = D.testsByPump[p].slice().reverse();
    body = `<div class="panel"><h3>Volumetric efficiency</h3><p class="sub">Green band = ${T.watch}% and above; dashed lines = inspect (${T.inspect}%) and overhaul (${T.overhaul}%) triggers.</p>${effChart(p, { w: 1000, h: 280 })}</div>
      <div class="panel">${ts.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>State</th><th class="num">Flow (BPH)</th><th class="num">Efficiency</th><th>Reading type</th><th class="num">Bearing (°C)</th><th class="num">Dampener (psi)</th><th>Status</th><th>Note</th></tr></thead><tbody>
        ${ts.map((t) => { const s = testStatus(t); return `<tr class="click" tabindex="0" data-open="${t.id}"><td class="nowrap">${fmtDate(t.date)}</td><td>${esc(t.state)}</td><td class="num">${fmtN(t.flow_bph)}</td><td class="num">${t.efficiency !== null ? badge(fmtE(t.efficiency) + "%", effLevel(t.efficiency)) : ""}</td><td>${esc(t.reading_type)}</td><td class="num">${fmtN(t.bearing_temp)}</td><td class="num">${fmtN(t.dampener_psi)}</td><td>${s ? badge(s, statusLevel(s)) : ""}</td><td class="long">${esc(t.note)}</td></tr>`; }).join("")}</tbody></table></div>` : emptyBlock("No tests yet", "")}</div>`;
  } else if (tab === "rounds") {
    const rr = D.roundRows.filter((y) => y.rp.pump === p);
    const pts = rr.filter((y) => y.rp.status === "Running" && y.rp.bearing_temp !== null).map((y) => ({ x: dms(y.round.date) + (y.round.time ? (Number(y.round.time.slice(0, 2)) * 60 + Number(y.round.time.slice(3))) * 6e4 : 0), y: Number(y.rp.bearing_temp), label: fmtDT(y.round.date, y.round.time), bad: Number(y.rp.bearing_temp) > T.bearingMax }));
    body = `<div class="panel"><h3>Bearing housing temperature</h3><p class="sub">°C at each round while running. Red dots are above ${T.bearingMax} °C.</p>${lineChart({ w: 1000, h: 280, series: [{ name: p, color: PCOL[p], points: pts }], refs: [{ y: T.bearingMax, color: "#B1000F", label: `Limit ${T.bearingMax} °C` }], unit: " °C", aria: `${p} bearing temperature`, emptyTitle: "No rounds yet" })}</div>
      <div class="panel">${rr.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Time</th><th>Status</th><th class="num">Disch. (psig)</th><th class="num">Suct. (psig)</th><th class="num">Bearing (°C)</th><th>Oil</th><th>Packing</th><th>Belts</th><th>Noise</th><th>Dampener</th><th>Leaks</th><th>Findings</th></tr></thead><tbody>
        ${rr.slice(0, 300).map(({ round: rd, rp }) => `<tr class="click${rp.findings.length ? " flag" : ""}" tabindex="0" data-open="${rd.id}"><td class="nowrap">${fmtDate(rd.date)}</td><td>${esc(rd.time)}</td><td><span class="st ${stClass(rp.status)}">${esc(rp.status)}</span></td><td class="num">${fmtN(rp.discharge)}</td><td class="num">${fmtN(rp.suction)}</td><td class="num ${rp.bearing_temp > T.bearingMax ? "cell-red" : ""}">${fmtN(rp.bearing_temp)}</td><td>${esc(rp.oil)}</td><td>${esc(rp.packing)}</td><td>${esc(rp.belts)}</td><td>${esc(rp.noise)}</td><td>${esc(rp.dampener)}</td><td>${esc(rp.other_leaks)}</td><td class="long">${esc(rp.findings.map((f) => f.t).join("; "))}</td></tr>`).join("")}</tbody></table></div>` : emptyBlock("No rounds yet", "")}</div>`;
  } else if (tab === "vibration") {
    const lv = latestVib(p);
    const V = S.settings.vibration;
    const pts = S.rounds.map((rd) => { const rp = rd.pumps.find((y) => y.pump === p); if (!rp || !rp.vib || !rp.vib.length) return null; const w = maxOf(rp.vib.map((v) => pointStatus(v).vel)); return w === null ? null : { x: dms(rd.date), y: w, label: fmtDT(rd.date, rd.time), bad: V.velWatch !== null && w >= V.velWatch }; }).filter(Boolean);
    body = `<div class="panel"><h3>Latest reading by measuring point</h3><p class="sub">${lv ? (lv.source === "Round" ? "Round of " + fmtDT(lv.date, lv.time) : "Route report, date not recorded") : "No readings yet"}.</p>
      ${lv ? `<table class="mini"><thead><tr><th>Point</th><th class="num">Vel V</th><th class="num">Vel H</th><th class="num">Vel A</th><th class="num">Acc V</th><th class="num">Acc H</th><th>Status</th></tr></thead><tbody>${L.points.map((pt) => lv.readings.find((v) => v.point === pt)).filter(Boolean).map((v) => { const s = pointStatus(v); return `<tr><td>${esc(v.point)}</td><td class="num">${fmtV(v.vel_v)}</td><td class="num">${fmtV(v.vel_h)}</td><td class="num">${fmtV(v.vel_a)}</td><td class="num">${fmtV(v.acc_v, 2)}</td><td class="num">${fmtV(v.acc_h, 2)}</td><td>${s.status ? badge(s.status, vibLevel(s.status)) : ""}</td></tr>`; }).join("")}</tbody></table>` : ""}</div>
      <div class="panel"><h3>Worst velocity at each round</h3><p class="sub">mm/s RMS, all points.</p>${lineChart({ w: 1000, h: 280, series: [{ name: p, color: PCOL[p], points: pts }], yMin: 0, refs: [V.velWatch !== null ? { y: V.velWatch, color: "#B8860B", label: `Watch ${V.velWatch}` } : null, V.velAct !== null ? { y: V.velAct, color: "#B1000F", label: `Act ${V.velAct}` } : null].filter(Boolean), unit: " mm/s", aria: `${p} worst vibration velocity`, emptyTitle: "No dated readings yet" })}</div>`;
  } else {
    body = `<div class="panel"><h3>RCM tasks for the export pumps</h3><p class="sub">The same analysis applies to all five pumps. Edit it on the RCM worksheet page.</p>${rcmTable(S.rcm, true)}</div>`;
  }
  const ribbonStatus = x.atRound ? `<span class="st lg ${stClass(x.atRound.status)}">${esc(x.atRound.status)}</span><span class="small muted">At the round of ${fmtDT(x.atRound.date, x.atRound.time)}</span>` : `<span class="st lg">No rounds yet</span>`;
  el.innerHTML = `
    <a class="back" href="#/pumps">← All pumps</a>
    <div class="rec-head"><span class="plate lg">${esc(p)}</span><div><h2>Crude shipping pump</h2><p>${esc(S.settings.pumpSpec || "")}</p></div>
      <div class="actions">${canEdit() ? `<a class="btn" href="#/test/new">Log a volumetric test</a><a class="btn primary" href="#/round/new">Log a round</a>` : ""}</div></div>
    <div class="ribbon">${ribbonStatus}
      <div class="pair"><span>Last test</span><b>${x.last ? fmtDate(x.last) : "–"}</b></div>
      <div class="pair"><span>Efficiency</span><b class="${x.eff !== null && x.eff < T.inspect ? "bad" : x.eff !== null && x.eff >= T.watch ? "good" : ""}">${x.eff !== null ? fmtE(x.eff) + "%" : "–"}</b></div>
      <div class="pair"><span>Since last test</span><b class="${x.due === "overdue" ? "bad" : ""}">${x.monthsSince !== null ? plural(x.monthsSince, "month") : "–"}</b></div>
      <div class="pair"><span>Decision</span><b>${badge(x.decision, x.level)}</b></div>
      <div class="pair"><span>Vibration</span><b>${x.vib.status ? `${fmtN(x.vib.worstVel)} mm/s ${badge(x.vib.status, vibLevel(x.vib.status))}` : "–"}</b></div>
    </div>
    <div class="tabs" role="tablist">${tabs.map(([k, h]) => `<button type="button" role="tab" aria-selected="${k === tab}" data-tab="${k}">${esc(h)}</button>`).join("")}</div>
    ${body}`;
  $$("[data-tab]", el).forEach((b) => (b.onclick = () => { location.hash = `#/pumps/${p}?tab=${b.dataset.tab}`; }));
  bindRows(el, (id) => (tab === "rounds" ? openRound(Number(id)) : openTest(Number(id))));
}

// ---------- RCM worksheet ----------
const RCM_COLS = [["ord", "#"], ["part", "Part (ISO 14224)"], ["func", "Function"], ["how_fails", "How it fails"], ["failure_mode", "Failure mode (ISO 14224)"], ["cause", "Likely cause"], ["effect", "What happens"], ["consequence", "Consequence"], ["warning", "Warning sign before failure"], ["task", "Task"], ["task_type", "Task type"], ["interval", "How often / trigger"], ["who", "Who"], ["record_on", "Record on"]];
function rcmTable(rows, compact) {
  const cols = compact ? RCM_COLS.filter(([k]) => ["ord", "part", "failure_mode", "warning", "task", "interval", "who", "record_on"].includes(k)) : RCM_COLS;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(([, h]) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>
    ${rows.map((r) => `<tr class="${compact ? "" : "click"}" ${compact ? "" : `tabindex="0" data-open="${r.id}"`}>${cols.map(([k]) => `<td class="${["task", "warning", "effect", "cause"].includes(k) ? "long" : ""}">${esc(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function vRcm(el) {
  el.innerHTML = `
    <div class="page-head"><div><h2>RCM worksheet</h2><p>What can fail on the export pumps, the warning signs, and the task that catches each one (IEC 60300-3-11). Part names and failure-mode codes follow ISO 14224. Confirm tasks and intervals with the OEM manual and the maintenance team.</p></div>
      <div class="actions"><button class="btn" type="button" id="exp">Export to Excel</button>${isAdmin() ? `<button class="btn primary" type="button" id="add">Add a row</button>` : ""}</div></div>
    ${S.rcm.length ? rcmTable(S.rcm, false) : emptyBlock("No rows yet", isAdmin() ? "Add the first failure mode." : "")}
    <p class="note muted small">${isAdmin() ? "Open a row to edit or delete it." : "Only the maintenance lead can change the worksheet."}</p>`;
  bindRows(el, (id) => openRcm(Number(id)));
  $("#exp", el).onclick = () => xlsxDownload(`RCM worksheet as of ${ddmmyyyy(D.today)}.xlsx`, [{ name: "RCM worksheet", cols: RCM_COLS.map(([k, h]) => ({ h, w: k === "ord" ? 5 : ["task", "warning", "effect", "cause"].includes(k) ? 40 : 22, t: k === "ord" ? "num" : "text", v: (r) => r[k] })), rows: S.rcm }]);
  if (isAdmin()) $("#add", el).onclick = () => editRcm(null);
}
function openRcm(id) {
  const r = S.rcm.find((x) => x.id === id);
  if (!r) return;
  const d = openDlg({
    title: `RCM row ${r.ord}: ${r.part || ""}`,
    body: `<dl class="dl">${RCM_COLS.filter(([k]) => r[k] !== null && r[k] !== "").map(([k, h]) => `<dt>${esc(h)}</dt><dd>${esc(r[k])}</dd>`).join("")}</dl>`,
    foot: isAdmin() ? `<button class="btn danger" type="button" id="del">Delete</button><div class="right"><button class="btn primary" type="button" id="edit">Edit</button></div>` : "",
  });
  if (!isAdmin()) return;
  $("#edit", d).onclick = () => editRcm(r);
  $("#del", d).onclick = async () => {
    if (!confirm(`Delete RCM row ${r.ord} (${r.part})? This can't be undone.`)) return;
    try { busy(true); await api("DELETE", `/api/rcm/${r.id}`); S.rcm = S.rcm.filter((x) => x.id !== r.id); d.close(); render(); toast(`Deleted RCM row ${r.ord}`); }
    catch (e) { toast(e.message); } finally { busy(false); }
  };
}
function editRcm(r) {
  const L = S.settings.lists;
  const next = r ? r.ord : Math.max(0, ...S.rcm.map((x) => x.ord)) + 1;
  const field = (k, h) => {
    const v = r ? r[k] : k === "ord" ? next : "";
    if (k === "consequence" || k === "task_type") {
      const list = k === "consequence" ? L.consequence : L.taskType;
      return `<div class="field"><label for="rc_${k}">${esc(h)}</label><select id="rc_${k}"><option value="">Select…</option>${list.map((x) => `<option${x === v ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></div>`;
    }
    if (k === "ord") return `<div class="field"><label for="rc_ord"># <span class="req">*</span></label><input type="number" id="rc_ord" value="${esc(v)}"></div>`;
    const req = k === "part" || k === "task" ? ` <span class="req">*</span>` : "";
    return `<div class="field ${["task", "warning", "effect", "cause"].includes(k) ? "span2" : ""}"><label for="rc_${k}">${esc(h)}${req}</label><textarea id="rc_${k}" rows="2">${esc(v ?? "")}</textarea></div>`;
  };
  const d = openDlg({
    title: r ? `Edit RCM row ${r.ord}` : "Add an RCM row",
    body: `<form class="fgrid" autocomplete="off" novalidate>${RCM_COLS.map(([k, h]) => field(k, h)).join("")}<p class="form-err span-all" id="rcErr" role="alert"></p></form>`,
    foot: `<span></span><div class="right"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="button" id="save">Save row</button></div>`,
  });
  $("#cancel", d).onclick = () => d.close();
  $("#save", d).onclick = async () => {
    const body = Object.fromEntries(RCM_COLS.map(([k]) => [k, $(`#rc_${k}`).value]));
    const btns = $$("button", d); btns.forEach((b) => (b.disabled = true));
    try {
      const saved = await api(r ? "PUT" : "POST", r ? `/api/rcm/${r.id}` : "/api/rcm", body);
      S.rcm = r ? S.rcm.map((x) => (x.id === saved.id ? saved : x)) : [...S.rcm, saved];
      S.rcm.sort((a, b) => a.ord - b.ord || a.id - b.id);
      d.close(); render(); toast(`Saved RCM row ${saved.ord}`);
    } catch (e) { $("#rcErr").textContent = e.message; } finally { btns.forEach((b) => (b.disabled = false)); }
  };
}
/* Part 3: entry forms, export, settings, printing, sign-in and routing. */

// ---------- round form ----------
const STATUS_COLOR = { Running: "#2E7D32", Standby: "#B8860B", Down: "#B1000F" };
function vRoundForm(el, r) {
  if (!canEdit()) { el.innerHTML = emptyBlock("Your account can't log rounds", "Ask the maintenance lead for editor access."); return; }
  const L = S.settings.lists;
  const editing = r.arg && r.arg !== "new" ? S.rounds.find((x) => x.id === Number(r.arg)) : null;
  if (r.arg && r.arg !== "new" && !editing) { el.innerHTML = emptyBlock("Round not found", "It may have been deleted."); return; }
  const prev = S.rounds.find((x) => !editing || (x.id !== editing.id && (x.date + (x.time || "")) <= (editing.date + (editing.time || ""))));
  const rp0 = (p) => (editing ? editing.pumps.find((x) => x.pump === p) : null) || {};
  const val = (p, k) => rp0(p)[k] ?? "";
  const vibVal = (p, pt, k) => { const v = (rp0(p).vib || []).find((x) => x.point === pt); return v ? v[k] ?? "" : ""; };
  const sel = (id, list, v, label) => `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}"><option value="">Select…</option>${list.map((x) => `<option${x === v ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></div>`;
  const numf = (id, label, v) => `<div class="field"><label for="${id}">${esc(label)}</label><input type="number" step="any" inputmode="decimal" id="${id}" value="${esc(v)}"></div>`;
  const blocks = PUMPS.map((p) => {
    const st = val(p, "status");
    const run = st === "Running";
    return `<section class="pump-block${run ? " is-run" : ""}" data-pump="${p}">
      <header>${plate(p, false)}
        <div class="pills" role="radiogroup" aria-label="${p} status">${L.status.map((s) => `<label class="pill" style="--c:${STATUS_COLOR[s] || "#A6A6A6"}"><input type="radio" name="st-${p}" value="${esc(s)}"${st === s ? " checked" : ""}><span>${esc(s)}</span></label>`).join("")}</div>
        <span class="small" data-find></span></header>
      <div data-run ${run ? "" : "hidden"}><div class="fgrid c4" style="margin-top:10px">
        ${numf(`${p}-discharge`, "Discharge pressure (psig)", val(p, "discharge"))}
        ${numf(`${p}-suction`, "Suction pressure (psig)", val(p, "suction"))}
        ${sel(`${p}-oil`, L.oil, val(p, "oil"), "Oil level")}
        ${sel(`${p}-packing`, L.packing, val(p, "packing"), "Packing seal leak")}
        ${sel(`${p}-belts`, L.belts, val(p, "belts"), "Belts")}
        ${sel(`${p}-noise`, L.noise, val(p, "noise"), "Noise or knocking")}
        ${numf(`${p}-bearing_temp`, "Bearing housing (°C)", val(p, "bearing_temp"))}
        ${sel(`${p}-dampener`, L.dampener, val(p, "dampener"), "Dampener gauge")}
        ${sel(`${p}-other_leaks`, L.otherLeaks, val(p, "other_leaks"), "Other leaks")}
      </div></div>
      <div class="field" style="margin-top:12px"><label for="${p}-remarks">Remarks</label><input type="text" id="${p}-remarks" value="${esc(val(p, "remarks"))}"></div>
      <div data-run ${run ? "" : "hidden"}><h4>Vibration (velocity mm/s RMS, acceleration g)</h4>
        <div class="tbl-wrap" style="max-height:none"><table class="vib-grid"><thead><tr><th>Measuring point</th><th>Velocity V</th><th>Velocity H</th><th>Velocity A</th><th>Accel. V</th><th>Accel. H</th><th>Status</th></tr></thead><tbody>
        ${L.points.map((pt, i) => `<tr><td class="pt">${esc(pt)}</td>${VIB_FIELDS.map(([k, h]) => `<td><input type="number" step="any" inputmode="decimal" id="${p}-${i}-${k}" aria-label="${p} ${esc(pt)} ${h}" value="${esc(vibVal(p, pt, k))}"></td>`).join("")}<td data-vst="${i}"></td></tr>`).join("")}
        </tbody></table></div></div>
    </section>`;
  }).join("");
  el.innerHTML = `
    <div class="page-head"><div><h2>${editing ? `Edit the round of ${fmtDT(editing.date, editing.time)}` : "Log a round"}</h2><p>Type the paper round sheet, pump by pump. A pump on standby or down needs only its status and any remark.</p></div>
      <div class="actions"><button class="btn" type="button" id="prt">Print blank sheet</button></div></div>
    <div class="form">
      <form class="panel" id="rf" autocomplete="off" novalidate>
        <div class="fgrid c3">
          <div class="field"><label for="rDate">Date <span class="req">*</span></label><input type="date" id="rDate" value="${esc(editing ? editing.date : todayISO())}"></div>
          <div class="field"><label for="rTime">Time <span class="req">*</span></label><input type="time" id="rTime" value="${esc(editing ? editing.time || "" : "")}"></div>
          <div class="field"><label for="rBy">Recorded by (on the sheet)</label><input type="text" id="rBy" value="${esc(editing ? editing.recorded_by || "" : "")}"></div>
        </div>
        ${blocks}
        <div class="form-foot"><span class="form-err" id="rErr" role="alert"></span><a class="btn" href="${editing ? "#/checks" : "#/checks"}">Cancel</a><button class="btn primary" type="submit">Save round</button></div>
      </form>
      <aside class="panel side-card" id="rSide"></aside>
    </div>`;
  const form = $("#rf", el);
  $("#prt", el).onclick = printRoundSheet;
  const readPump = (p) => {
    const blk = $(`[data-pump="${p}"]`, form);
    const status = ($(`input[name="st-${p}"]:checked`, blk) || {}).value || "";
    const g = (k) => { const x = $(`#${CSS.escape(p + "-" + k)}`, blk); return x ? x.value.trim() : ""; };
    const rp = { pump: p, status, remarks: g("remarks"), vib: [] };
    if (status === "Running") {
      for (const k of ["discharge", "suction", "oil", "packing", "belts", "noise", "bearing_temp", "dampener", "other_leaks"]) rp[k] = g(k);
      L.points.forEach((pt, i) => {
        const v = { point: pt };
        for (const [k] of VIB_FIELDS) v[k] = g(`${i}-${k}`);
        if (VIB_FIELDS.some(([k]) => v[k] !== "")) rp.vib.push(v);
      });
    }
    return rp;
  };
  const numOrNull = (x) => (x === "" || x === undefined ? null : Number(x));
  const asRecord = (rp) => ({ ...rp, bearing_temp: numOrNull(rp.bearing_temp), vib: rp.vib.map((v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "point" ? x : numOrNull(x)]))) });
  const update = () => {
    const found = [];
    for (const p of PUMPS) {
      const blk = $(`[data-pump="${p}"]`, form);
      const rp = asRecord(readPump(p));
      const run = rp.status === "Running";
      $$("[data-run]", blk).forEach((x) => (x.hidden = !run));
      blk.classList.toggle("is-run", run);
      const f = rp.status ? findingsOf(rp) : [];
      $("[data-find]", blk).innerHTML = f.length ? `<b class="red">${plural(f.length, "finding")}</b>` : "";
      f.forEach((x) => found.push([p, x.t]));
      L.points.forEach((pt, i) => {
        const cell = $(`[data-vst="${i}"]`, blk);
        if (!cell) return;
        const v = rp.vib.find((x) => x.point === pt);
        const s = v ? pointStatus(v) : { status: "" };
        cell.innerHTML = s.status ? badge(s.status, vibLevel(s.status)) : "";
      });
    }
    const prevRows = prev ? PUMPS.map((p) => {
      const x = prev.pumps.find((y) => y.pump === p);
      if (!x) return "";
      const w = maxOf((x.vib || []).map((v) => pointStatus(v).vel));
      return `<tr><td>${esc(p.slice(-1))}</td><td>${esc(x.status)}</td><td class="num">${fmtN(x.bearing_temp)}</td><td class="num">${fmtN(x.discharge)}</td><td class="num">${fmtN(w)}</td></tr>`;
    }).join("") : "";
    $("#rSide").innerHTML = `<h3>This round</h3><p class="sub">Findings update as you type. Report each one or raise it in SAP.</p>
      ${found.length ? `<ul class="findings">${found.map(([p, t]) => `<li>${plate(p, false)}<span>${esc(t)}</span></li>`).join("")}</ul>` : `<p class="small muted" style="margin:0">No findings so far.</p>`}
      <h3>Previous round</h3><p class="sub">${prev ? fmtDT(prev.date, prev.time) : "None yet."}</p>
      ${prev ? `<table class="mini"><thead><tr><th>Pump</th><th>Status</th><th class="num">Bearing °C</th><th class="num">Disch. psig</th><th class="num">Worst mm/s</th></tr></thead><tbody>${prevRows}</tbody></table>` : ""}`;
  };
  form.addEventListener("input", (e) => { form.classList.add("dirty"); e.target.classList.remove("bad"); update(); });
  form.addEventListener("change", () => { $("#rErr").textContent = ""; update(); });
  update();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $$(".bad", form).forEach((x) => x.classList.remove("bad"));
    const body = { date: $("#rDate").value, time: $("#rTime").value, recorded_by: $("#rBy").value.trim(), pumps: PUMPS.map(readPump) };
    const missing = [];
    if (!body.date) { missing.push("the date"); $("#rDate").classList.add("bad"); }
    if (!body.time) { missing.push("the time"); $("#rTime").classList.add("bad"); }
    const noStatus = body.pumps.filter((x) => !x.status).map((x) => x.pump);
    if (noStatus.length) missing.push(`a status for ${listText(noStatus)}`);
    if (missing.length) { $("#rErr").textContent = `Add ${listText(missing)} to save.`; return; }
    const btns = $$("button, a.btn", form); btns.forEach((b) => (b.disabled = true));
    $("#rErr").textContent = "";
    try {
      busy(true, "Saving the round…");
      const saved = await api(editing ? "PUT" : "POST", editing ? `/api/rounds/${editing.id}` : "/api/rounds", body);
      S.rounds = editing ? S.rounds.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...S.rounds];
      index();
      form.classList.remove("dirty");
      const n = saved.pumps.reduce((s, x) => s + x.findings.length, 0);
      toast(`Saved the round of ${fmtDT(saved.date, saved.time)} with ${plural(n, "finding")}`);
      location.hash = "#/checks";
    } catch (err) { $("#rErr").textContent = err.message; } finally { busy(false); btns.forEach((b) => (b.disabled = false)); }
  });
}

// ---------- volumetric test form ----------
function vTestForm(el) {
  if (!canEdit()) { el.innerHTML = emptyBlock("Your account can't log tests", "Ask the maintenance lead for editor access."); return; }
  const L = S.settings.lists, rated = Number(S.settings.ratedFlow) || 179;
  const rows = PUMPS.map((p) => `<tr data-pump="${p}">
    <td>${plate(p, false)}</td>
    <td><select id="${p}-state" aria-label="${p} state"><option value="">Not tested</option>${L.testState.map((x) => `<option>${esc(x)}</option>`).join("")}</select></td>
    <td><input type="number" step="any" inputmode="decimal" id="${p}-flow" aria-label="${p} flow rate (BPH)" style="width:96px"></td>
    <td class="num" data-bpd></td><td class="num" data-eff></td>
    <td><select id="${p}-type" aria-label="${p} reading type">${L.readingType.map((x) => `<option>${esc(x)}</option>`).join("")}</select></td>
    <td><input type="number" step="any" inputmode="decimal" id="${p}-bearing" aria-label="${p} bearing housing temperature" style="width:80px"></td>
    <td><input type="number" step="any" inputmode="decimal" id="${p}-damp" aria-label="${p} dampener pre-charge" style="width:80px"></td>
    <td><input type="text" id="${p}-note" aria-label="${p} note" style="min-width:180px"></td></tr>`).join("");
  el.innerHTML = `
    <div class="page-head"><div><h2>Log a volumetric test</h2><p>Type the test sheet. Leave a pump on "Not tested" if it was not part of this test. Efficiency = flow ÷ ${rated} BPH × 100.</p></div>
      <div class="actions"><button class="btn" type="button" id="prt">Print blank sheet</button></div></div>
    <div class="form stack">
      <form class="panel" id="tf" autocomplete="off" novalidate>
        <div class="fgrid c3"><div class="field"><label for="tDate">Test date <span class="req">*</span></label><input type="date" id="tDate" value="${todayISO()}"></div></div>
        <div class="tbl-wrap" style="margin-top:16px;max-height:none"><table class="tbl test-grid"><thead><tr><th>Pump</th><th>State</th><th>Flow, LACT unit (BPH)</th><th class="num">BPD</th><th class="num">Efficiency</th><th>Reading type</th><th>Bearing (°C)</th><th>Dampener (psi)</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="form-foot"><span class="form-err" id="tErr" role="alert"></span><a class="btn" href="#/tests">Cancel</a><button class="btn primary" type="submit">Save test</button></div>
      </form>
      <aside class="panel side-card" id="tSide"></aside>
    </div>`;
  const form = $("#tf", el);
  $("#prt", el).onclick = printTestSheet;
  const readRow = (p) => {
    const g = (k) => $(`#${CSS.escape(p + "-" + k)}`, form).value.trim();
    return { pump: p, state: g("state"), flow_bph: g("flow"), reading_type: g("type"), bearing_temp: g("bearing"), dampener_psi: g("damp"), note: g("note") };
  };
  const update = () => {
    const date = $("#tDate").value || todayISO();
    const side = [];
    for (const p of PUMPS) {
      const tr = $(`tr[data-pump="${p}"]`, form);
      const r = readRow(p);
      const flowIn = $(`#${CSS.escape(p + "-flow")}`, form);
      flowIn.disabled = r.state === "Down";
      const flow = r.state === "Running" && r.flow_bph !== "" ? Number(r.flow_bph) : null;
      const eff = flow !== null && Number.isFinite(flow) ? Math.round((flow / rated) * 1000) / 10 : null;
      $("[data-bpd]", tr).textContent = eff !== null ? fmtN(flow * 24) : "";
      $("[data-eff]", tr).innerHTML = eff !== null ? badge(fmtE(eff) + "%", effLevel(eff)) : "";
      if (!r.state) continue;
      const hyp = [...D.testsByPump[p], { date, pump: p, state: r.state, efficiency: eff, reading_type: r.reading_type || "Routine", flow_bph: flow }];
      const asOf = date > D.today ? date : D.today;
      const dNew = decide(hyp, asOf);
      const before = D.pump[p];
      side.push(`<tr><td>${plate(p, false)}</td><td class="num">${before.eff !== null ? fmtE(before.eff) + "%" : "–"}<span class="sec">${fmtDate(before.last)}</span></td><td class="num">${eff !== null ? fmtE(eff) + "%" : r.state === "Down" ? "Down" : "–"}</td><td class="num">${fmtSigned(dNew.change)}</td><td>${badge(dNew.decision, dNew.level)}</td></tr>`);
    }
    $("#tSide").innerHTML = `<h3>What this test means</h3><p class="sub">Each tested pump's previous efficiency, the new reading, the change per month since that test, and the decision the new reading leads to.</p>
      ${side.length ? `<table class="mini"><thead><tr><th>Pump</th><th class="num">Previous test</th><th class="num">This test</th><th class="num">Change per month (points)</th><th>Decision</th></tr></thead><tbody>${side.join("")}</tbody></table>` : `<p class="small muted" style="margin:0">Pick a state for a pump to see its result.</p>`}`;
  };
  form.addEventListener("input", (e) => { form.classList.add("dirty"); e.target.classList.remove("bad"); update(); });
  form.addEventListener("change", () => { $("#tErr").textContent = ""; update(); });
  update();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $$(".bad", form).forEach((x) => x.classList.remove("bad"));
    const date = $("#tDate").value;
    const rowsIn = PUMPS.map(readRow).filter((r) => r.state);
    const missing = [];
    if (!date) { missing.push("the test date"); $("#tDate").classList.add("bad"); }
    if (!rowsIn.length) missing.push("a state for at least one pump");
    const noFlow = rowsIn.filter((r) => r.state === "Running" && r.flow_bph === "").map((r) => r.pump);
    noFlow.forEach((p) => $(`#${CSS.escape(p + "-flow")}`, form).classList.add("bad"));
    if (noFlow.length) missing.push(`the flow rate for ${listText(noFlow)}`);
    if (missing.length) { $("#tErr").textContent = `Add ${listText(missing)} to save.`; return; }
    const btns = $$("button", form); btns.forEach((b) => (b.disabled = true));
    $("#tErr").textContent = "";
    try {
      busy(true, "Saving the test…");
      const saved = await api("POST", "/api/tests", { date, rows: rowsIn });
      S.tests = [...S.tests, ...saved];
      index();
      form.classList.remove("dirty");
      toast(`Saved the volumetric test of ${fmtDate(date)} for ${plural(saved.length, "pump")}`);
      location.hash = "#/tests";
    } catch (err) { $("#tErr").textContent = err.message; } finally { busy(false); btns.forEach((b) => (b.disabled = false)); }
  });
}

// ---------- Excel export ----------
const byRoundAsc = (x, y) => (x.round.date + (x.round.time || "")).localeCompare(y.round.date + (y.round.time || "")) || x.round.id - y.round.id || x.rp.pump.localeCompare(y.rp.pump);
function fileName(page, from, to) {
  if (!from && !to) return `${page} as of ${ddmmyyyy(D.today)}.xlsx`;
  if (from && to && from === to) return `${page} for ${ddmmyyyy(from)}.xlsx`;
  const first = [S.tests.map((t) => t.date).sort()[0], S.rounds.map((r) => r.date).sort()[0]].filter(Boolean).sort()[0] || D.today;
  return `${page} between ${ddmmyyyy(from || first)} and ${ddmmyyyy(to || D.today)}.xlsx`;
}
function xlsxDownload(filename, sheets) {
  if (!window.XLSX) { toast("The Excel library did not load. Refresh the page and try again."); return; }
  const X = window.XLSX;
  const wb = X.utils.book_new();
  for (const sh of sheets) {
    let ws;
    if (sh.cover) {
      ws = X.utils.aoa_to_sheet(sh.rows);
      sh.rows.forEach((row, R) => row.forEach((_, C) => {
        const cell = ws[X.utils.encode_cell({ r: R, c: C })];
        if (cell) cell.s = { font: { name: "Arial", sz: R === 0 ? 12 : 10, bold: R === 0 || C === 0 }, alignment: { vertical: "top", wrapText: true } };
      }));
      ws["!cols"] = [{ wch: 26 }, { wch: 80 }];
    } else {
      const aoa = [sh.cols.map((c) => c.h)];
      for (const r of sh.rows) {
        aoa.push(sh.cols.map((c) => {
          let v = c.v(r);
          if (v === undefined || v === "") v = null;
          if (v !== null && c.t === "date") { const [y, m, d] = String(v).split("-").map(Number); return new Date(y, m - 1, d); }
          if (v !== null && c.t === "num") return Number(v);
          return v;
        }));
      }
      ws = X.utils.aoa_to_sheet(aoa, { dateNF: "dd-mmm-yyyy" });
      for (let R = 0; R < aoa.length; R++) {
        for (let C = 0; C < sh.cols.length; C++) {
          const cell = ws[X.utils.encode_cell({ r: R, c: C })];
          if (!cell) continue;
          const col = sh.cols[C];
          if (R === 0) {
            cell.s = { font: { name: "Arial", sz: 10, bold: true }, fill: { patternType: "solid", fgColor: { rgb: "F2F2F2" } }, border: { bottom: { style: "thin", color: { rgb: "999999" } } }, alignment: { vertical: "top", wrapText: true, horizontal: col.t === "num" ? "right" : "left" } };
          } else {
            cell.s = { font: { name: "Arial", sz: 10 }, alignment: { vertical: "top", wrapText: typeof cell.v === "string" && cell.v.length > 40 } };
            if (col.t === "date") cell.z = "dd-mmm-yyyy";
          }
        }
      }
      ws["!cols"] = sh.cols.map((c) => ({ wch: c.w || 12 }));
      if (aoa.length > 1) ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: sh.cols.length - 1 } }) };
    }
    X.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  X.writeFile(wb, filename);
  toast(`Downloaded ${filename}`);
}
function testSheet(rows) {
  return {
    name: "Volumetric tests", rows, cols: [
      { h: "Date", t: "date", w: 13, v: (t) => t.date }, { h: "Pump", w: 9, v: (t) => t.pump }, { h: "State", w: 9, v: (t) => t.state },
      { h: "Flow (BPH)", t: "num", w: 10, v: (t) => t.flow_bph }, { h: "Flow (BPD)", t: "num", w: 10, v: (t) => (t.flow_bph !== null ? t.flow_bph * 24 : null) },
      { h: "Volumetric efficiency (%)", t: "num", w: 13, v: (t) => t.efficiency }, { h: "Reading type", w: 12, v: (t) => t.reading_type },
      { h: "Bearing housing (°C)", t: "num", w: 12, v: (t) => t.bearing_temp }, { h: "Dampener pre-charge (psi)", t: "num", w: 13, v: (t) => t.dampener_psi },
      { h: "Status", w: 26, v: (t) => testStatus(t) }, { h: "Note", w: 40, v: (t) => t.note },
    ],
  };
}
function roundSheet(rr) {
  return {
    name: "Rounds", rows: rr, cols: [
      { h: "Date", t: "date", w: 13, v: (x) => x.round.date }, { h: "Time", w: 7, v: (x) => x.round.time }, { h: "Recorded by", w: 16, v: (x) => x.round.recorded_by },
      { h: "Pump", w: 9, v: (x) => x.rp.pump }, { h: "Status", w: 9, v: (x) => x.rp.status },
      { h: "Discharge (psig)", t: "num", w: 10, v: (x) => x.rp.discharge }, { h: "Suction (psig)", t: "num", w: 10, v: (x) => x.rp.suction },
      { h: "Oil level", w: 11, v: (x) => x.rp.oil }, { h: "Packing seal leak", w: 10, v: (x) => x.rp.packing }, { h: "Belts", w: 12, v: (x) => x.rp.belts },
      { h: "Noise or knocking", w: 10, v: (x) => x.rp.noise }, { h: "Bearing housing (°C)", t: "num", w: 10, v: (x) => x.rp.bearing_temp },
      { h: "Dampener gauge", w: 10, v: (x) => x.rp.dampener }, { h: "Other leaks", w: 9, v: (x) => x.rp.other_leaks },
      { h: "Remarks", w: 30, v: (x) => x.rp.remarks }, { h: "Findings (automatic)", w: 40, v: (x) => x.rp.findings.map((f) => f.t).join("; ") },
    ],
  };
}
function vibSheet(rr, route = []) {
  const rows = [
    ...route.map((v) => ({ date: null, time: null, pump: v.pump, v, src: "Route report (date not recorded)" })),
    ...rr.flatMap((x) => (x.rp.vib || []).map((v) => ({ date: x.round.date, time: x.round.time, pump: x.rp.pump, v, src: "Round" }))),
  ];
  return {
    name: "Vibration", rows, cols: [
      { h: "Date", t: "date", w: 13, v: (r) => r.date }, { h: "Time", w: 7, v: (r) => r.time }, { h: "Pump", w: 9, v: (r) => r.pump }, { h: "Measuring point", w: 18, v: (r) => r.v.point },
      { h: "Velocity V (mm/s)", t: "num", w: 10, v: (r) => r.v.vel_v }, { h: "Velocity H (mm/s)", t: "num", w: 10, v: (r) => r.v.vel_h }, { h: "Velocity A (mm/s)", t: "num", w: 10, v: (r) => r.v.vel_a },
      { h: "Acceleration V (g)", t: "num", w: 10, v: (r) => r.v.acc_v }, { h: "Acceleration H (g)", t: "num", w: 10, v: (r) => r.v.acc_h },
      { h: "Worst velocity (mm/s)", t: "num", w: 11, v: (r) => pointStatus(r.v).vel }, { h: "Status", w: 9, v: (r) => pointStatus(r.v).status }, { h: "Source", w: 28, v: (r) => r.src },
    ],
  };
}
function decisionSheet(asOf, pumps) {
  const rows = pumps.map((p) => ({ p, d: decide(D.testsByPump[p], asOf) }));
  return {
    name: "Decisions", rows, cols: [
      { h: "Pump", w: 9, v: (r) => r.p }, { h: "Last test", t: "date", w: 13, v: (r) => r.d.last }, { h: "Efficiency (%)", t: "num", w: 11, v: (r) => (r.d.eff !== null ? roundTo(r.d.eff, 1) : null) },
      { h: "Previous test", t: "date", w: 13, v: (r) => r.d.prev }, { h: "Previous efficiency (%)", t: "num", w: 11, v: (r) => (r.d.prevEff !== null ? roundTo(r.d.prevEff, 1) : null) },
      { h: "Change per month (points)", t: "num", w: 12, v: (r) => r.d.change }, { h: "Months to inspect trigger", t: "num", w: 12, v: (r) => r.d.monthsToTrigger },
      { h: "Forecast to inspect trigger", w: 16, v: (r) => r.d.forecastText }, { h: "Months since last test", t: "num", w: 11, v: (r) => r.d.monthsSince },
      { h: "Decision", w: 40, v: (r) => r.d.decision },
    ],
  };
}
function coverSheet(title, lines) {
  const T = S.settings.triggers, V = S.settings.vibration;
  return {
    name: "About this export", cover: true, rows: [[title, ""], ["", ""], ...lines,
      ["Exported by", `${S.user.name} (${S.user.email})`], ["Exported on", fmtDT(todayISO(), nowHM())],
      ["Trigger levels", `Overhaul below ${T.overhaul}%, inspect below ${T.inspect}%, watch below ${T.watch}%, after repair at least ${T.afterRepair}%, bearing max ${T.bearingMax} °C, rated flow ${S.settings.ratedFlow} BPH per pump`],
      ["Vibration limits", `Velocity watch ${fmtN(V.velWatch)} / act ${fmtN(V.velAct)} mm/s RMS; acceleration ${V.accWatch !== null || V.accAct !== null ? `watch ${fmtN(V.accWatch, 2)} / act ${fmtN(V.accAct, 2)} g` : "no limits set"}`],
      ["Source", "Export Pump RCM web tool, Ogbele flowstation"]],
  };
}
function exportOverview() {
  xlsxDownload(`Overview as of ${ddmmyyyy(D.today)}.xlsx`, [decisionSheet(D.today, PUMPS), {
    name: "Fleet capacity", rows: D.fleet, cols: [{ h: "Test date", t: "date", w: 13, v: (f) => f.date }, { h: "Fleet flow (BPH)", t: "num", w: 12, v: (f) => roundTo(f.bph, 1) }, { h: "Fleet capacity (%)", t: "num", w: 12, v: (f) => roundTo(f.pct, 1) }],
  }]);
}

// ---------- Export data page ----------
function quarterStart(iso) { const [y, m] = iso.split("-").map(Number); return `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`; }
function vExport(el) {
  const t = D.today;
  const monthStart = t.slice(0, 8) + "01";
  const lastMonthEnd = addDays(monthStart, -1);
  const presets = [
    ["Last 7 days", addDays(t, -6), t], ["This month", monthStart, t], ["Last month", lastMonthEnd.slice(0, 8) + "01", lastMonthEnd],
    ["This quarter", quarterStart(t), t], ["This year", t.slice(0, 4) + "-01-01", t], ["All records", "", ""],
  ];
  const defaults = { from: monthStart, to: t, rounds: true, vib: true, tests: true, decisions: true, pumps: PUMPS.slice() };
  initUI(defaults);
  const inR = (d) => d && (!UI.from || d >= UI.from) && (!UI.to || d <= UI.to);
  const rr = D.roundRows.filter((x) => inR(x.round.date) && UI.pumps.includes(x.rp.pump));
  const nRounds = new Set(rr.map((x) => x.round.id)).size;
  const nVib = rr.reduce((s, x) => s + (x.rp.vib || []).length, 0) + (UI.from ? 0 : S.routeVib.filter((v) => UI.pumps.includes(v.pump)).length);
  const tests = S.tests.filter((x) => inR(x.date) && UI.pumps.includes(x.pump));
  const asOf = UI.to || t;
  const ds = [["rounds", "Rounds (checks)", `${plural(nRounds, "round")}, ${plural(rr.length, "pump check")}`], ["vib", "Vibration readings", plural(nVib, "reading")], ["tests", "Volumetric tests", plural(tests.length, "test reading")], ["decisions", `Pump decisions as of ${fmtDate(asOf)}`, plural(UI.pumps.length, "pump")]];
  el.innerHTML = `
    <div class="page-head"><div><h2>Export data</h2><p>Download any period as one Excel workbook: one sheet per dataset, plus a sheet describing the export.</p></div></div>
    <div class="form">
      <form class="panel" id="xf" autocomplete="off" novalidate>
        <h3>Period</h3><p class="sub">Pick a quick period or type the dates. Leave both dates empty for every record.</p>
        <div class="pills" style="margin-bottom:12px">${presets.map(([h, f, to], i) => `<button type="button" class="btn${UI.from === f && UI.to === to ? " primary" : ""}" data-preset="${i}">${esc(h)}</button>`).join("")}</div>
        <div class="fgrid"><div class="field"><label for="xFrom">From</label><input type="date" id="xFrom" value="${esc(UI.from)}"></div><div class="field"><label for="xTo">To</label><input type="date" id="xTo" value="${esc(UI.to)}"></div></div>
        <h3>Datasets</h3><p class="sub">Tick the records to include.</p>
        <div class="pills" role="group" aria-label="Datasets">${ds.map(([k, h]) => `<label class="pill"><input type="checkbox" data-ds="${k}"${UI[k] ? " checked" : ""}><span>${esc(h)}</span></label>`).join("")}</div>
        <h3>Pumps</h3><p class="sub">All five unless you untick some.</p>
        <div class="pills" role="group" aria-label="Pumps">${PUMPS.map((p) => `<label class="pill" style="--c:${PCOL[p]}"><input type="checkbox" data-pp="${p}"${UI.pumps.includes(p) ? " checked" : ""}><span>${p}</span></label>`).join("")}</div>
        <div class="form-foot"><span class="form-err" id="xErr" role="alert"></span><button class="btn primary" type="submit">Download Excel file</button></div>
      </form>
      <aside class="panel side-card"><h3>What you'll get</h3><p class="sub">${UI.from || UI.to ? `${UI.from ? fmtDate(UI.from) : "First record"} to ${fmtDate(UI.to || t)}` : "Every record"}${UI.pumps.length < PUMPS.length ? ", " + esc(UI.pumps.join(", ")) : ", all pumps"}.</p>
        <table class="mini"><tbody>${ds.map(([k, h, n]) => `<tr><td>${UI[k] ? "✓" : "–"}</td><td>${esc(h)}</td><td class="num">${esc(n)}</td></tr>`).join("")}</tbody></table>
        <p class="note">The route-report vibration readings have no date, so they are included only when the From date is empty.</p></aside>
    </div>`;
  const rerender = () => vExport(el);
  $$("[data-preset]", el).forEach((b) => (b.onclick = () => { const p = presets[Number(b.dataset.preset)]; UI.from = p[1]; UI.to = p[2]; rerender(); }));
  $("#xFrom", el).onchange = (e) => { UI.from = e.target.value; rerender(); };
  $("#xTo", el).onchange = (e) => { UI.to = e.target.value; rerender(); };
  $$("[data-ds]", el).forEach((c) => (c.onchange = () => { UI[c.dataset.ds] = c.checked; rerender(); }));
  $$("[data-pp]", el).forEach((c) => (c.onchange = () => { UI.pumps = PUMPS.filter((p) => (p === c.dataset.pp ? c.checked : UI.pumps.includes(p))); rerender(); }));
  $("#xf", el).onsubmit = (e) => {
    e.preventDefault();
    const missing = [];
    if (!["rounds", "vib", "tests", "decisions"].some((k) => UI[k])) missing.push("at least one dataset");
    if (!UI.pumps.length) missing.push("at least one pump");
    if (missing.length) { $("#xErr").textContent = `Tick ${listText(missing)} to export.`; return; }
    if (UI.from && UI.to && UI.from > UI.to) { $("#xErr").textContent = "The From date is after the To date."; return; }
    const period = UI.from || UI.to ? `${UI.from ? fmtDate(UI.from) : "First record"} to ${fmtDate(UI.to || t)}` : "All records";
    const sheets = [coverSheet("Export pump data", [["Period", period], ["Pumps", UI.pumps.join(", ")], ["Datasets", ds.filter(([k]) => UI[k]).map(([, h]) => h).join(", ")]])];
    const rrAsc = rr.slice().sort((x, y) => (x.round.date + (x.round.time || "")).localeCompare(y.round.date + (y.round.time || "")) || x.round.id - y.round.id || x.rp.pump.localeCompare(y.rp.pump));
    if (UI.rounds) sheets.push(roundSheet(rrAsc));
    if (UI.vib) sheets.push(vibSheet(rrAsc, UI.from ? [] : S.routeVib.filter((v) => UI.pumps.includes(v.pump))));
    if (UI.tests) sheets.push(testSheet(tests));
    if (UI.decisions) sheets.push(decisionSheet(asOf, UI.pumps));
    xlsxDownload(fileName("Export pump data", UI.from, UI.to), sheets);
  };
}

// ---------- Settings ----------
const LIST_EDIT = [["oil", "Oil level"], ["packing", "Packing seal leak"], ["belts", "Belts"], ["noise", "Noise or knocking"], ["dampener", "Dampener gauge"], ["otherLeaks", "Other leaks"], ["points", "Measuring points"], ["consequence", "RCM consequence"], ["taskType", "RCM task type"]];
function vSettings(el) {
  if (!isAdmin()) { el.innerHTML = emptyBlock("Settings are for the maintenance lead", "Ask an admin to change trigger levels, lists or users."); return; }
  const st = S.settings, T = st.triggers, V = st.vibration, L = st.lists;
  const nf = (id, label, v, req = true) => `<div class="field"><label for="${id}">${esc(label)}${req ? ` <span class="req">*</span>` : ""}</label><input type="number" step="any" id="${id}" value="${esc(v ?? "")}"></div>`;
  const roleName = { admin: "Admin", editor: "Editor", viewer: "Viewer" };
  el.innerHTML = `
    <div class="page-head"><div><h2>Settings</h2><p>Trigger levels, limits, lists and user accounts. Changes apply to every page as soon as they are saved.</p></div></div>
    <form class="panel" id="sf" autocomplete="off" novalidate>
      <h3>Trigger levels</h3><p class="sub">From the toolkit, agreed with the team. Efficiency in %, bearing in °C, flow in BPH per pump. The test interval sets when "Since last test" turns amber (one interval) and red (two).</p>
      <div class="fgrid c4">${nf("sOver", "Overhaul below (%)", T.overhaul)}${nf("sInsp", "Inspect valves and packing below (%)", T.inspect)}${nf("sWatch", "Watch below (%)", T.watch)}${nf("sAfter", "After repair, at least (%)", T.afterRepair)}
        ${nf("sBear", "Bearing housing maximum (°C)", T.bearingMax)}${nf("sRated", "Rated flow per pump (BPH)", st.ratedFlow)}${nf("sInt", "Volumetric test interval (months)", st.testIntervalMonths)}${nf("sRpd", "Rounds expected per day", st.roundsPerDay)}</div>
      <h3>Vibration limits</h3><p class="sub">Velocity in mm/s RMS: ISO 20816-3, 15–300 kW, flexible foundation (as commonly quoted; confirm against the standard). Acceleration in g: ISO gives no overall limit, so set it from the pumps' own baseline. Leave a limit blank for no status.</p>
      <div class="fgrid c4">${nf("vW", "Velocity watch from", V.velWatch, false)}${nf("vA", "Velocity act from", V.velAct, false)}${nf("aW", "Acceleration watch from", V.accWatch, false)}${nf("aA", "Acceleration act from", V.accAct, false)}</div>
      <h3>Dropdown lists</h3><p class="sub">One option per line. In the round lists, the first option is the normal one and any other choice is a finding; for packing, only the last option counts as a finding.</p>
      <div class="fgrid c3">${LIST_EDIT.map(([k, h]) => `<div class="field"><label for="l_${k}">${esc(h)}</label><textarea id="l_${k}" rows="${Math.max(3, L[k].length + 1)}">${esc(L[k].join("\n"))}</textarea></div>`).join("")}</div>
      <div class="form-foot"><span class="form-err" id="sErr" role="alert"></span><button class="btn primary" type="submit">Save settings</button></div>
    </form>
    <div class="panel"><h3>Users</h3><p class="sub">Admin: everything, including settings and users. Editor: types in rounds and tests, and corrects them. Viewer: reads, prints and exports. New users set their own password at first sign-in.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Password</th><th></th></tr></thead><tbody>
      ${S.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${roleName[u.role]}</td><td>${u.must_change ? `<span class="badge plan">Must set their own</span>` : `<span class="badge ok">Set</span>`}</td>
        <td class="nowrap"><button class="btn" type="button" data-ue="${u.id}">Edit</button> <button class="btn" type="button" data-ur="${u.id}">Reset password</button> ${u.id === S.user.id ? "" : `<button class="btn danger" type="button" data-ud="${u.id}">Delete</button>`}</td></tr>`).join("")}
      </tbody></table></div>
      <h3>Add a user</h3><p class="sub">Give them the temporary password in person; they replace it the first time they sign in.</p>
      <form id="uf" class="fgrid c4" autocomplete="off" novalidate>
        <div class="field"><label for="uName">Name <span class="req">*</span></label><input type="text" id="uName"></div>
        <div class="field"><label for="uEmail">Email <span class="req">*</span></label><input type="email" id="uEmail"></div>
        <div class="field"><label for="uRole">Role <span class="req">*</span></label><select id="uRole"><option value="editor">Editor</option><option value="viewer">Viewer</option><option value="admin">Admin</option></select></div>
        <div class="field"><label for="uPass">Temporary password <span class="req">*</span></label><input type="text" id="uPass" placeholder="8 or more characters"></div>
        <div class="form-foot span-all" style="margin-top:0"><span class="form-err" id="uErr" role="alert"></span><button class="btn primary" type="submit">Add user</button></div>
      </form>
    </div>`;
  const sf = $("#sf", el);
  sf.addEventListener("input", () => sf.classList.add("dirty"));
  sf.onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => $("#" + id).value;
    const body = {
      triggers: { overhaul: v("sOver"), inspect: v("sInsp"), watch: v("sWatch"), afterRepair: v("sAfter"), bearingMax: v("sBear") },
      ratedFlow: v("sRated"), testIntervalMonths: v("sInt"), roundsPerDay: v("sRpd"),
      vibration: { velWatch: v("vW"), velAct: v("vA"), accWatch: v("aW"), accAct: v("aA") },
      lists: Object.fromEntries(LIST_EDIT.map(([k]) => [k, v("l_" + k).split("\n").map((x) => x.trim()).filter(Boolean)])),
    };
    const btn = $("button[type=submit]", sf); btn.disabled = true;
    try {
      busy(true, "Saving settings…");
      S.settings = await api("PUT", "/api/settings", body);
      index(); sf.classList.remove("dirty"); vSettings(el); toast("Saved the settings");
    } catch (err) { $("#sErr").textContent = err.message; } finally { busy(false); btn.disabled = false; }
  };
  $("#uf", el).onsubmit = async (e) => {
    e.preventDefault();
    const body = { name: $("#uName").value, email: $("#uEmail").value, role: $("#uRole").value, password: $("#uPass").value };
    try {
      busy(true);
      const u = await api("POST", "/api/users", body);
      S.users = [...S.users, u].sort((a, b) => a.name.localeCompare(b.name));
      vSettings(el); toast(`Added ${u.name} as ${roleName[u.role].toLowerCase()}`);
    } catch (err) { $("#uErr").textContent = err.message; } finally { busy(false); }
  };
  $$("[data-ue]", el).forEach((b) => (b.onclick = () => {
    const u = S.users.find((x) => x.id === Number(b.dataset.ue));
    const d = openDlg({
      title: `Edit ${u.name}`, cls: "narrow",
      body: `<div class="fgrid"><div class="field"><label for="eName">Name</label><input type="text" id="eName" value="${esc(u.name)}"></div>
        <div class="field"><label for="eRole">Role</label><select id="eRole">${["editor", "viewer", "admin"].map((r) => `<option value="${r}"${u.role === r ? " selected" : ""}>${roleName[r]}</option>`).join("")}</select></div>
        <p class="form-err span-all" id="eErr" role="alert"></p></div>`,
      foot: `<span></span><div class="right"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="button" id="save">Save user</button></div>`,
    });
    $("#cancel", d).onclick = () => d.close();
    $("#save", d).onclick = async () => {
      try {
        const nu = await api("PUT", `/api/users/${u.id}`, { name: $("#eName").value, role: $("#eRole").value });
        S.users = S.users.map((x) => (x.id === nu.id ? nu : x)); d.close(); vSettings(el); toast(`Saved ${nu.name}`);
      } catch (err) { $("#eErr").textContent = err.message; }
    };
  }));
  $$("[data-ur]", el).forEach((b) => (b.onclick = () => {
    const u = S.users.find((x) => x.id === Number(b.dataset.ur));
    const d = openDlg({
      title: `Reset the password for ${u.name}`, cls: "narrow",
      body: `<div class="field"><label for="rpPass">New temporary password</label><input type="text" id="rpPass" placeholder="8 or more characters"></div><p class="small muted">They will set their own password the next time they sign in.</p><p class="form-err" id="rpErr" role="alert"></p>`,
      foot: `<span></span><div class="right"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="button" id="save">Reset password</button></div>`,
    });
    $("#cancel", d).onclick = () => d.close();
    $("#save", d).onclick = async () => {
      try {
        await api("POST", `/api/users/${u.id}/reset`, { password: $("#rpPass").value });
        S.users = S.users.map((x) => (x.id === u.id ? { ...x, must_change: true } : x)); d.close(); vSettings(el); toast(`Reset the password for ${u.name}`);
      } catch (err) { $("#rpErr").textContent = err.message; }
    };
  }));
  $$("[data-ud]", el).forEach((b) => (b.onclick = async () => {
    const u = S.users.find((x) => x.id === Number(b.dataset.ud));
    if (!confirm(`Delete the account for ${u.name} (${u.email})? This can't be undone.`)) return;
    try { busy(true); await api("DELETE", `/api/users/${u.id}`); S.users = S.users.filter((x) => x.id !== u.id); vSettings(el); toast(`Deleted ${u.name}`); }
    catch (err) { toast(err.message); } finally { busy(false); }
  }));
}

// ---------- blank sheets for printing ----------
function printNow(html) {
  const area = $("#printArea");
  area.innerHTML = html;
  const img = $("img", area);
  const ready = img && !img.complete ? img.decode().catch(() => {}) : Promise.resolve();
  ready.then(() => {
    window.addEventListener("afterprint", () => { area.innerHTML = ""; }, { once: true });
    window.print();
  });
}
const tickOpts = (list) => list.map((x) => `<span class="box"></span>${esc(x)}`).join(" ");
const POINT_ABBR = { "Motor NDE": "M NDE", "Motor DE": "M DE", "Gearbox input NDE": "GI NDE", "Gearbox input DE": "GI DE", "Gearbox output NDE": "GO NDE", "Gearbox output DE": "GO DE" };
function roundSheetHtml() {
  const L = S.settings.lists, T = S.settings.triggers;
  const col = (p) => `<div class="pcol"><div class="ptag">${p}</div><table>
    <tr><td colspan="2"><b>Status</b><br>${tickOpts(L.status)}</td></tr>
    <tr><th>Discharge (psig)</th><td class="fill"></td></tr>
    <tr><th>Suction (psig)</th><td class="fill"></td></tr>
    <tr><td colspan="2"><b>Oil level</b><br>${tickOpts(L.oil)}</td></tr>
    <tr><td colspan="2"><b>Packing seal leak</b><br>${tickOpts(L.packing)}</td></tr>
    <tr><td colspan="2"><b>Belts</b><br>${tickOpts(L.belts)}</td></tr>
    <tr><td colspan="2"><b>Noise or knocking</b><br>${tickOpts(L.noise)}</td></tr>
    <tr><th>Bearing housing (°C)</th><td class="fill"></td></tr>
    <tr><td colspan="2"><b>Dampener gauge</b><br>${tickOpts(L.dampener)}</td></tr>
    <tr><td colspan="2"><b>Other leaks</b><br>${tickOpts(L.otherLeaks)}</td></tr>
    <tr><td colspan="2"><b>Remarks</b><div style="height:20px"></div></td></tr></table>
    <table class="vt"><tr><th>Point</th><th>Vel V</th><th>Vel H</th><th>Vel A</th><th>Acc V</th><th>Acc H</th></tr>
    ${L.points.map((pt) => `<tr><td>${esc(POINT_ABBR[pt] || pt)}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join("")}</table></div>`;
  return `<div class="sheet"><div class="sh-head"><div><h1>Export pump round sheet</h1><div>Crude shipping pumps P-101A to P-101E · Ogbele flowstation · twice a day: operator checks, condition monitoring and vibration</div></div><img src="img/aradel-logo.png" alt="Aradel Holdings"></div>
    <div class="sh-meta"><div>Date <span></span></div><div>Time <span></span></div><div>Recorded by <span style="min-width:200px"></span></div></div>
    <div class="cols5">${PUMPS.map(col).join("")}</div>
    <div class="foot">Points: M = motor, GI = gearbox input shaft, GO = gearbox output shaft; NDE / DE = non-drive / drive end. Velocity in mm/s RMS, acceleration in g. A pump on standby or down: tick its status and add any remark only. Bearing housing above ${T.bearingMax} °C or anything abnormal: report it or raise it in SAP. Type this sheet into the Export Pump RCM tool (Log a round).</div></div>`;
}
function testSheetHtml() {
  const L = S.settings.lists, rated = Number(S.settings.ratedFlow) || 179;
  return `<div class="sheet"><div class="sh-head"><div><h1>Crude oil export pumps volumetric efficiency test</h1><div>Crude shipping pumps P-101A to P-101E · Ogbele flowstation · monthly</div></div><img src="img/aradel-logo.png" alt="Aradel Holdings"></div>
    <table style="margin:4px 0 8px"><tr><th>Model</th><th>Piston dia</th><th>Pump rpm</th><th>BPH</th><th>BPD</th><th>Piston gear ratio</th><th>Sheave ratio</th><th>Motor rpm</th><th>BHP</th></tr>
      <tr><td>1550</td><td>4.000 in</td><td>60</td><td>${rated}</td><td>${(rated * 24).toLocaleString("en-GB")}</td><td>5.92:1</td><td>2.77:1</td><td>990</td><td>52</td></tr></table>
    <div class="sh-meta"><div>Test date <span></span></div><div>Tested by <span style="min-width:220px"></span></div></div>
    <table class="vt"><tr><th style="width:9%">Pump tag</th><th style="width:13%">State</th><th style="width:10%">Flow rate, LACT unit (BPH)</th><th style="width:7%">BPD</th><th style="width:8%">Volumetric efficiency %</th><th style="width:14%">Reading type</th><th style="width:8%">Bearing housing (°C)</th><th style="width:8%">Dampener pre-charge (psi)</th><th>Note</th></tr>
      ${PUMPS.map((p) => `<tr style="height:15mm"><td><b>${p}</b></td><td>${tickOpts(L.testState)}</td><td></td><td></td><td></td><td>${tickOpts(L.readingType)}</td><td></td><td></td><td></td></tr>`).join("")}</table>
    <div class="foot">Volumetric rate is based on 100% volumetric efficiency (${rated} BPH). Efficiency = flow ÷ ${rated} × 100; BPD = BPH × 24. A pump that is down: tick Down and note why. Type this sheet into the Export Pump RCM tool (Log a volumetric test).</div></div>`;
}
const printRoundSheet = () => printNow(roundSheetHtml());
const printTestSheet = () => printNow(testSheetHtml());

// ---------- sign-in, routing, start ----------
function showLogin(msg) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#loginForm").hidden = false;
  const pw = $("#pwForm"); if (pw) pw.remove();
  $("#liErr").textContent = msg || "";
  setTimeout(() => $("#liEmail").focus(), 0);
}
function showPasswordCard(first) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#loginForm").hidden = true;
  const old = $("#pwForm"); if (old) old.remove();
  const f = document.createElement("form");
  f.className = "login-card"; f.id = "pwForm"; f.noValidate = true; f.autocomplete = "off";
  f.innerHTML = `<img src="img/aradel-logo.png" alt="Aradel Holdings"><div><h1>Set your own password</h1><p>${first ? "You signed in with a temporary password. Choose your own to carry on." : ""}</p></div>
    <div class="field"><label for="pwCur">Temporary password</label><input type="password" id="pwCur" autocomplete="current-password"></div>
    <div class="field"><label for="pwNew">New password (8 or more characters)</label><input type="password" id="pwNew" autocomplete="new-password"></div>
    <div class="field"><label for="pwNew2">New password again</label><input type="password" id="pwNew2" autocomplete="new-password"></div>
    <p class="form-err" id="pwErr" role="alert"></p><button class="btn primary block" type="submit">Save password</button>
    <button class="link" type="button" id="pwOut">Sign out</button>`;
  $("#login").appendChild(f);
  $("#pwOut").onclick = () => signOut();
  f.onsubmit = async (e) => {
    e.preventDefault();
    if ($("#pwNew").value.length < 8) { $("#pwErr").textContent = "The new password needs at least 8 characters."; return; }
    if ($("#pwNew").value !== $("#pwNew2").value) { $("#pwErr").textContent = "The two new passwords don't match."; return; }
    try { busy(true); const r = await api("POST", "/api/auth/password", { current: $("#pwCur").value, next: $("#pwNew").value }); S.user = r.user; await enterApp(); toast("Your password is set"); }
    catch (err) { $("#pwErr").textContent = err.message; } finally { busy(false); }
  };
  setTimeout(() => $("#pwCur").focus(), 0);
}
function changePasswordDialog() {
  const d = openDlg({
    title: "Change your password", cls: "narrow",
    body: `<div class="fgrid"><div class="field span-all"><label for="cpCur">Current password</label><input type="password" id="cpCur" autocomplete="current-password"></div>
      <div class="field"><label for="cpNew">New password</label><input type="password" id="cpNew" autocomplete="new-password"></div><div class="field"><label for="cpNew2">New password again</label><input type="password" id="cpNew2" autocomplete="new-password"></div>
      <p class="form-err span-all" id="cpErr" role="alert"></p></div>`,
    foot: `<span></span><div class="right"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="button" id="save">Change password</button></div>`,
  });
  $("#cancel", d).onclick = () => d.close();
  $("#save", d).onclick = async () => {
    if ($("#cpNew").value.length < 8) { $("#cpErr").textContent = "The new password needs at least 8 characters."; return; }
    if ($("#cpNew").value !== $("#cpNew2").value) { $("#cpErr").textContent = "The two new passwords don't match."; return; }
    try { await api("POST", "/api/auth/password", { current: $("#cpCur").value, next: $("#cpNew").value }); d.close(); toast("Your password is changed"); }
    catch (err) { $("#cpErr").textContent = err.message; }
  };
}
function signOut(msg) {
  store.clear();
  try { if (msg) sessionStorage.setItem("flash", msg); } catch { /* ignore */ }
  location.href = location.pathname;
}
async function load(quiet) {
  const d = await api("GET", "/api/bootstrap", null, { quiet });
  S.user = d.user; S.settings = d.settings; S.rounds = d.rounds; S.routeVib = d.routeVib; S.tests = d.tests; S.rcm = d.rcm; S.users = d.users || [];
  index();
}
function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  const roleName = { admin: "Admin", editor: "Editor", viewer: "Viewer" }[S.user.role];
  $("#who").innerHTML = `<b>${esc(S.user.name)}</b><span>${esc(S.user.email)} · ${roleName}</span><br><button class="link" type="button" id="chpw">Change password</button>`;
  $("#chpw").onclick = changePasswordDialog;
  $("#ctaLog").hidden = !canEdit();
  $("#navSettings").hidden = !isAdmin();
}
async function enterApp() {
  busy(true);
  try {
    await load();
    showApp();
    UI = {}; uiKey = "";
    if (location.hash !== "#/overview") location.hash = "#/overview";
    else render();
  } finally { busy(false); }
}
function parseHash() {
  const h = location.hash.replace(/^#\/?/, "");
  const [pathPart, q = ""] = h.split("?");
  const parts = pathPart.split("/").filter(Boolean);
  return { name: parts[0] || "overview", arg: parts[1] ? decodeURIComponent(parts[1]) : null, q: new URLSearchParams(q) };
}
const VIEWS = { overview: vOverview, trends: vTrends, tests: vTests, checks: vChecks, vibration: vVibration, pumps: vPumps, rcm: vRcm, export: vExport, settings: vSettings, round: vRoundForm, test: vTestForm };
function render() {
  if (!S.user || !S.settings) return;
  const r = parseHash();
  if (!VIEWS[r.name]) { location.replace("#/overview"); return; }
  const d = $("#dlg"); if (d.open) d.close();
  $$("#nav a").forEach((a) => { if (a.dataset.r === r.name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  const key = r.name + "/" + (r.arg || "");
  if (key !== uiKey) { UI = {}; uiKey = key; }
  VIEWS[r.name](main, r);
}
let lastHash = location.hash, reverting = false;
window.addEventListener("hashchange", () => {
  if (reverting) { reverting = false; return; }
  const dirty = $("form.dirty", main);
  if (dirty && !confirm("Leave this page? What you typed has not been saved.")) { reverting = true; location.hash = lastHash; return; }
  lastHash = location.hash;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});
window.addEventListener("beforeunload", (e) => { if ($("form.dirty", main)) { e.preventDefault(); e.returnValue = ""; } });
window.addEventListener("pageshow", (e) => { if (e.persisted && S.user) render(); });

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#liEmail").value.trim(), password = $("#liPass").value;
  if (!email || !password) { $("#liErr").textContent = `Add your ${!email && !password ? "email and password" : !email ? "email" : "password"} to sign in.`; return; }
  const btn = $("button[type=submit]", e.target); btn.disabled = true;
  const slow = setTimeout(() => ($("#liSlow").hidden = false), 4000);
  $("#liErr").textContent = "";
  try {
    const r = await api("POST", "/api/auth/login", { email, password }, { quiet: true });
    S.token = r.token; store.set(r.token); S.user = r.user;
    $("#liPass").value = "";
    if (r.user.must_change) showPasswordCard(true);
    else await enterApp();
  } catch (err) { $("#liErr").textContent = err.message; } finally { btn.disabled = false; clearTimeout(slow); $("#liSlow").hidden = true; }
});
$("#btnOut").onclick = () => signOut();
$("#btnRefresh").onclick = async () => {
  if ($("form.dirty", main) && !confirm("Refresh now? What you typed on this page has not been saved.")) return;
  try { busy(true); await load(); render(); toast("Data refreshed"); } catch (e) { toast(e.message); } finally { busy(false); }
};
// Silent refresh every 2 minutes when it can't disturb anyone.
setInterval(async () => {
  if (!S.user || document.visibilityState !== "visible" || $("#dlg").open || $("form.dirty", main)) return;
  const r = parseHash();
  if (r.name === "round" || r.name === "test" || r.name === "settings" || r.name === "export") return;
  try { await load(true); render(); } catch { /* try again next time */ }
}, 120000);

(async function start() {
  let flash = null;
  try { flash = sessionStorage.getItem("flash"); sessionStorage.removeItem("flash"); } catch { /* ignore */ }
  S.token = store.get();
  if (!S.token) { showLogin(flash); return; }
  busy(true);
  try { await load(); showApp(); render(); }
  catch (e) {
    if (/Set your own password/.test(e.message)) showPasswordCard(true);
    else { store.clear(); S.token = null; showLogin(e.message); }
  } finally { busy(false); }
})();
})();
