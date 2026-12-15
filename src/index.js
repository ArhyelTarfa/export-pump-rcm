// Export Pump RCM web tool: API (and, when run locally, the static pages).
// On Vercel this file is detected as the Express entry point and runs as one Vercel Function;
// the pages in public/ are served by Vercel's CDN.
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pool, tx, ready, ConfigError } from "./db.js";

// The API refuses to run until JWT_SECRET is long enough (checked on every request, so a missing
// setting shows a clear message instead of a crashed function).
const JWT_SECRET = process.env.JWT_SECRET || "";
const SECRET_OK = JWT_SECRET.length >= 32;

const PUMPS = ["P-101A", "P-101B", "P-101C", "P-101D", "P-101E"];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: { directives: { "img-src": ["'self'", "data:", "blob:"] } } }));
app.use(express.json({ limit: "2mb" }));

// ---------- helpers ----------
const str = (v, max = 200) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

function num(v, label, min, max) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new HttpError(400, `${label} must be a number.`);
  if (n < min || n > max) throw new HttpError(400, `${label} must be between ${min} and ${max}.`);
  return n;
}
function pick(v, list, label) {
  const s = str(v, 60);
  if (s === null) return null;
  if (!list.includes(s)) throw new HttpError(400, `${label} must be one of: ${list.join(", ")}.`);
  return s;
}
function listMissing(items) {
  if (!items.length) return;
  const text = items.length === 1 ? items[0] : items.slice(0, -1).join(", ") + " and " + items.at(-1);
  throw new HttpError(400, `Add ${text} to save.`);
}

async function getSettings(db = pool) {
  const r = await db.query("select key, value from settings");
  return Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
}

// The home address shows the sign-in page. On Vercel, vercel.json rewrites "/" to the page; this
// redirect is the fallback if a request for "/" reaches the server anyway.
app.get("/", (req, res) => res.redirect(302, "/index.html"));

// Wait for the tables and starting data before any API call.
app.use("/api", async (req, res, next) => {
  try {
    if (!SECRET_OK) throw new ConfigError("The server is not set up yet: JWT_SECRET must be at least 32 characters.");
    await ready();
    next();
  } catch (e) {
    next(e);
  }
});

// ---------- auth ----------
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Wait 15 minutes and try again." },
});

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, must_change: u.must_change });

app.post("/api/auth/login", loginLimit, async (req, res) => {
  const email = (str(req.body?.email, 200) || "").toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || !password) throw new HttpError(400, "Add your email and password to sign in.");
  const r = await pool.query("select * from users where email = $1", [email]);
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(password, u.pass_hash))) {
    throw new HttpError(401, "That email and password don't match. Check them and try again.");
  }
  const token = jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: "12h" });
  res.json({ token, user: publicUser(u) });
});

async function auth(req, res, next) {
  try {
    const h = req.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    if (!token) throw new HttpError(401, "Your session has ended. Sign in again.");
    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      throw new HttpError(401, "Your session has ended. Sign in again.");
    }
    const r = await pool.query("select * from users where id = $1", [payload.id]);
    if (!r.rows[0]) throw new HttpError(401, "Your session has ended. Sign in again.");
    req.user = r.rows[0];
    next();
  } catch (e) {
    next(e);
  }
}
const need = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return next(new HttpError(403, "Your account can't do this. Ask the maintenance lead."));
  if (req.user.must_change && req.path !== "/api/auth/password") return next(new HttpError(403, "Set your own password first."));
  next();
};
const anyone = need("admin", "editor", "viewer");
const editors = need("admin", "editor");
const admins = need("admin");

app.post("/api/auth/password", auth, async (req, res) => {
  const current = String(req.body?.current || "");
  const next = String(req.body?.next || "");
  if (next.length < 8) throw new HttpError(400, "The new password needs at least 8 characters.");
  if (!(await bcrypt.compare(current, req.user.pass_hash))) throw new HttpError(400, "Your current password is not right.");
  const hash = await bcrypt.hash(next, 10);
  const r = await pool.query("update users set pass_hash = $1, must_change = false where id = $2 returning *", [hash, req.user.id]);
  res.json({ user: publicUser(r.rows[0]) });
});

// ---------- bootstrap ----------
async function loadRounds(where = "", params = []) {
  const rounds = await pool.query(`select id, date, time, recorded_by, created_by, created_at, updated_at from rounds ${where} order by date desc, time desc nulls last, id desc`, params);
  if (!rounds.rowCount) return [];
  const ids = rounds.rows.map((r) => r.id);
  const pumps = await pool.query("select * from round_pumps where round_id = any($1) order by pump", [ids]);
  const vib = await pool.query("select * from vib_readings where round_id = any($1) order by id", [ids]);
  const byRound = new Map(rounds.rows.map((r) => [r.id, { ...r, pumps: [] }]));
  for (const p of pumps.rows) byRound.get(p.round_id).pumps.push({ ...p, vib: [] });
  for (const v of vib.rows) {
    const rd = byRound.get(v.round_id);
    const p = rd && rd.pumps.find((x) => x.pump === v.pump);
    if (p) p.vib.push(v);
  }
  return [...byRound.values()];
}

app.get("/api/bootstrap", auth, anyone, async (req, res) => {
  const [settings, rounds, vib, tests, rcm] = await Promise.all([
    getSettings(),
    loadRounds(),
    pool.query("select * from vib_readings where round_id is null order by pump, id"),
    pool.query("select * from tests order by date, pump, id"),
    pool.query("select * from rcm order by ord, id"),
  ]);
  let users = [];
  if (req.user.role === "admin") {
    users = (await pool.query("select id, email, name, role, must_change, created_at from users order by name")).rows;
  }
  res.json({ user: publicUser(req.user), settings, rounds, routeVib: vib.rows, tests: tests.rows, rcm: rcm.rows, users });
});

// ---------- rounds ----------
function cleanRound(body, settings) {
  const L = settings.lists;
  const missing = [];
  const date = str(body?.date, 10);
  const time = str(body?.time, 5);
  if (!date) missing.push("the date");
  else if (!isDate(date)) throw new HttpError(400, "The date is not valid.");
  if (!time) missing.push("the time");
  else if (!isTime(time)) throw new HttpError(400, "The time must be HH:MM.");
  const recorded_by = str(body?.recorded_by, 120);
  const given = Array.isArray(body?.pumps) ? body.pumps : [];
  const pumps = [];
  for (const pump of PUMPS) {
    const p = given.find((x) => x && x.pump === pump) || {};
    const status = pick(p.status, L.status, `${pump} status`);
    if (!status) {
      missing.push(`a status for ${pump}`);
      continue;
    }
    const row = { pump, status, remarks: str(p.remarks, 500), vib: [] };
    if (status === "Running") {
      Object.assign(row, {
        discharge: num(p.discharge, `${pump} discharge pressure`, 0, 5000),
        suction: num(p.suction, `${pump} suction pressure`, -15, 1000),
        oil: pick(p.oil, L.oil, `${pump} oil level`),
        packing: pick(p.packing, L.packing, `${pump} packing seal leak`),
        belts: pick(p.belts, L.belts, `${pump} belts`),
        noise: pick(p.noise, L.noise, `${pump} noise`),
        bearing_temp: num(p.bearing_temp, `${pump} bearing housing temperature`, -10, 250),
        dampener: pick(p.dampener, L.dampener, `${pump} dampener gauge`),
        other_leaks: pick(p.other_leaks, L.otherLeaks, `${pump} other leaks`),
      });
      for (const v of Array.isArray(p.vib) ? p.vib : []) {
        const point = pick(v?.point, L.points, `${pump} measuring point`);
        if (!point) continue;
        const r = {
          point,
          vel_v: num(v.vel_v, `${pump} ${point} velocity V`, 0, 100),
          vel_h: num(v.vel_h, `${pump} ${point} velocity H`, 0, 100),
          vel_a: num(v.vel_a, `${pump} ${point} velocity A`, 0, 100),
          acc_v: num(v.acc_v, `${pump} ${point} acceleration V`, 0, 100),
          acc_h: num(v.acc_h, `${pump} ${point} acceleration H`, 0, 100),
        };
        if ([r.vel_v, r.vel_h, r.vel_a, r.acc_v, r.acc_h].some((x) => x !== null)) row.vib.push(r);
      }
    }
    pumps.push(row);
  }
  listMissing(missing);
  return { date, time, recorded_by, pumps };
}

async function writeRoundChildren(c, roundId, round) {
  for (const p of round.pumps) {
    await c.query(
      `insert into round_pumps(round_id, pump, status, discharge, suction, oil, packing, belts, noise, bearing_temp, dampener, other_leaks, remarks)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [roundId, p.pump, p.status, p.discharge ?? null, p.suction ?? null, p.oil ?? null, p.packing ?? null, p.belts ?? null, p.noise ?? null, p.bearing_temp ?? null, p.dampener ?? null, p.other_leaks ?? null, p.remarks]
    );
    for (const v of p.vib) {
      await c.query(
        "insert into vib_readings(round_id, date, pump, point, vel_v, vel_h, vel_a, acc_v, acc_h, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Round')",
        [roundId, round.date, p.pump, v.point, v.vel_v, v.vel_h, v.vel_a, v.acc_v, v.acc_h]
      );
    }
  }
}

app.post("/api/rounds", auth, editors, async (req, res) => {
  const round = cleanRound(req.body, await getSettings());
  const id = await tx(async (c) => {
    const r = await c.query("insert into rounds(date, time, recorded_by, created_by) values ($1,$2,$3,$4) returning id", [round.date, round.time, round.recorded_by, req.user.id]);
    await writeRoundChildren(c, r.rows[0].id, round);
    return r.rows[0].id;
  });
  res.status(201).json((await loadRounds("where id = $1", [id]))[0]);
});

app.put("/api/rounds/:id", auth, editors, async (req, res) => {
  const id = Number(req.params.id);
  const round = cleanRound(req.body, await getSettings());
  await tx(async (c) => {
    const r = await c.query("update rounds set date = $1, time = $2, recorded_by = $3, updated_at = now() where id = $4", [round.date, round.time, round.recorded_by, id]);
    if (!r.rowCount) throw new HttpError(404, "That round no longer exists.");
    await c.query("delete from round_pumps where round_id = $1", [id]);
    await c.query("delete from vib_readings where round_id = $1", [id]);
    await writeRoundChildren(c, id, round);
  });
  res.json((await loadRounds("where id = $1", [id]))[0]);
});

app.delete("/api/rounds/:id", auth, editors, async (req, res) => {
  const r = await pool.query("delete from rounds where id = $1", [Number(req.params.id)]);
  if (!r.rowCount) throw new HttpError(404, "That round no longer exists.");
  res.json({ ok: true });
});

// ---------- volumetric tests ----------
function cleanTestRow(p, date, settings, label) {
  const L = settings.lists;
  const state = pick(p.state, L.testState, `${label} state`) || "Running";
  const row = {
    date,
    pump: p.pump,
    state,
    flow_bph: state === "Down" ? null : num(p.flow_bph, `${label} flow rate`, 0, 1000),
    reading_type: pick(p.reading_type, L.readingType, `${label} reading type`) || "Routine",
    bearing_temp: num(p.bearing_temp, `${label} bearing housing temperature`, -10, 250),
    dampener_psi: num(p.dampener_psi, `${label} dampener pre-charge`, 0, 5000),
    note: str(p.note, 500),
  };
  const rated = Number(settings.ratedFlow) || 179;
  row.efficiency = row.flow_bph === null ? null : Math.round((row.flow_bph / rated) * 1000) / 10;
  return row;
}

app.post("/api/tests", auth, editors, async (req, res) => {
  const settings = await getSettings();
  const date = str(req.body?.date, 10);
  const missing = [];
  if (!date) missing.push("the test date");
  else if (!isDate(date)) throw new HttpError(400, "The test date is not valid.");
  const given = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const rows = [];
  for (const pump of PUMPS) {
    const p = given.find((x) => x && x.pump === pump);
    if (!p || !p.state) continue;
    const row = cleanTestRow({ ...p, pump }, date, settings, pump);
    if (row.state === "Running" && row.flow_bph === null) missing.push(`the flow rate for ${pump}`);
    rows.push(row);
  }
  if (!rows.length && date) missing.push("at least one pump");
  listMissing(missing);
  const saved = await tx(async (c) => {
    const out = [];
    for (const r of rows) {
      const q = await c.query(
        `insert into tests(date, pump, state, flow_bph, efficiency, reading_type, bearing_temp, dampener_psi, note, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
        [r.date, r.pump, r.state, r.flow_bph, r.efficiency, r.reading_type, r.bearing_temp, r.dampener_psi, r.note, req.user.id]
      );
      out.push(q.rows[0]);
    }
    return out;
  });
  res.status(201).json(saved);
});

app.put("/api/tests/:id", auth, editors, async (req, res) => {
  const id = Number(req.params.id);
  const settings = await getSettings();
  const old = (await pool.query("select * from tests where id = $1", [id])).rows[0];
  if (!old) throw new HttpError(404, "That test no longer exists.");
  const date = str(req.body?.date, 10);
  if (!date || !isDate(date)) listMissing(["the test date"]);
  const row = cleanTestRow({ ...req.body, pump: old.pump }, date, settings, old.pump);
  if (row.state === "Running" && row.flow_bph === null) listMissing([`the flow rate for ${old.pump}`]);
  // Keep the efficiency as reported on the site sheet unless the flow changed.
  if (row.flow_bph !== null && old.flow_bph !== null && Number(old.flow_bph) === row.flow_bph && old.efficiency !== null) row.efficiency = old.efficiency;
  const q = await pool.query(
    `update tests set date=$1, state=$2, flow_bph=$3, efficiency=$4, reading_type=$5, bearing_temp=$6, dampener_psi=$7, note=$8, updated_at=now()
     where id=$9 returning *`,
    [row.date, row.state, row.flow_bph, row.efficiency, row.reading_type, row.bearing_temp, row.dampener_psi, row.note, id]
  );
  res.json(q.rows[0]);
});

app.delete("/api/tests/:id", auth, editors, async (req, res) => {
  const r = await pool.query("delete from tests where id = $1", [Number(req.params.id)]);
  if (!r.rowCount) throw new HttpError(404, "That test no longer exists.");
  res.json({ ok: true });
});

// ---------- settings ----------
const FIXED_LISTS = ["status", "testState", "readingType"];
app.put("/api/settings", auth, admins, async (req, res) => {
  const cur = await getSettings();
  const b = req.body || {};
  const t = b.triggers || {};
  const triggers = {
    overhaul: num(t.overhaul, "Overhaul trigger", 0, 100),
    inspect: num(t.inspect, "Inspect trigger", 0, 100),
    watch: num(t.watch, "Watch trigger", 0, 100),
    afterRepair: num(t.afterRepair, "After-repair target", 0, 100),
    bearingMax: num(t.bearingMax, "Bearing maximum", 0, 250),
  };
  const missing = Object.entries(triggers).filter(([, v]) => v === null).map(([k]) => ({ overhaul: "the overhaul trigger", inspect: "the inspect trigger", watch: "the watch trigger", afterRepair: "the after-repair target", bearingMax: "the bearing maximum" })[k]);
  const ratedFlow = num(b.ratedFlow, "Rated flow", 1, 1000);
  if (ratedFlow === null) missing.push("the rated flow");
  const testIntervalMonths = num(b.testIntervalMonths, "Test interval", 0.25, 24);
  if (testIntervalMonths === null) missing.push("the test interval");
  const roundsPerDay = num(b.roundsPerDay, "Rounds per day", 1, 12);
  if (roundsPerDay === null) missing.push("the rounds per day");
  listMissing(missing);
  if (!(triggers.overhaul < triggers.inspect && triggers.inspect < triggers.watch)) {
    throw new HttpError(400, "Triggers must rise in order: overhaul, then inspect, then watch.");
  }
  const v = b.vibration || {};
  const vibration = {
    velWatch: num(v.velWatch, "Velocity watch limit", 0, 100),
    velAct: num(v.velAct, "Velocity act limit", 0, 100),
    accWatch: num(v.accWatch, "Acceleration watch limit", 0, 100),
    accAct: num(v.accAct, "Acceleration act limit", 0, 100),
  };
  const lists = { ...cur.lists };
  for (const [k, arr] of Object.entries(b.lists || {})) {
    if (!(k in lists) || FIXED_LISTS.includes(k)) continue;
    const clean = (Array.isArray(arr) ? arr : []).map((x) => str(x, 60)).filter(Boolean);
    if (!clean.length) throw new HttpError(400, `The ${k} list needs at least one entry.`);
    lists[k] = [...new Set(clean)];
  }
  const next = { triggers, ratedFlow, vibration, testIntervalMonths, roundsPerDay, lists };
  await tx(async (c) => {
    for (const [key, value] of Object.entries(next)) {
      await c.query("insert into settings(key, value) values ($1,$2) on conflict (key) do update set value = excluded.value", [key, JSON.stringify(value)]);
    }
  });
  res.json(await getSettings());
});

// ---------- RCM worksheet ----------
const RCM_FIELDS = ["part", "func", "how_fails", "failure_mode", "cause", "effect", "consequence", "warning", "task", "task_type", "interval", "who", "record_on"];
function cleanRcm(b) {
  const out = { ord: num(b?.ord, "Row number", 1, 999) };
  for (const f of RCM_FIELDS) out[f] = str(b?.[f], 600);
  const missing = [];
  if (out.ord === null) missing.push("the row number");
  if (!out.part) missing.push("the part");
  if (!out.task) missing.push("the task");
  listMissing(missing);
  return out;
}
app.post("/api/rcm", auth, admins, async (req, res) => {
  const r = cleanRcm(req.body);
  const cols = ["ord", ...RCM_FIELDS];
  const q = await pool.query(
    `insert into rcm(${cols.join(", ")}) values (${cols.map((_, i) => "$" + (i + 1)).join(", ")}) returning *`,
    [r.ord, ...RCM_FIELDS.map((f) => r[f])]
  );
  res.status(201).json(q.rows[0]);
});
app.put("/api/rcm/:id", auth, admins, async (req, res) => {
  const r = cleanRcm(req.body);
  const sets = ["ord = $1", ...RCM_FIELDS.map((f, i) => `${f} = $${i + 2}`)].join(", ");
  const q = await pool.query(`update rcm set ${sets} where id = $${RCM_FIELDS.length + 2} returning *`, [r.ord, ...RCM_FIELDS.map((f) => r[f]), Number(req.params.id)]);
  if (!q.rowCount) throw new HttpError(404, "That row no longer exists.");
  res.json(q.rows[0]);
});
app.delete("/api/rcm/:id", auth, admins, async (req, res) => {
  const q = await pool.query("delete from rcm where id = $1", [Number(req.params.id)]);
  if (!q.rowCount) throw new HttpError(404, "That row no longer exists.");
  res.json({ ok: true });
});

// ---------- users ----------
const ROLES = ["admin", "editor", "viewer"];
app.post("/api/users", auth, admins, async (req, res) => {
  const email = (str(req.body?.email, 200) || "").toLowerCase();
  const name = str(req.body?.name, 120);
  const role = str(req.body?.role, 10);
  const password = String(req.body?.password || "");
  const missing = [];
  if (!name) missing.push("a name");
  if (!email) missing.push("an email");
  if (!role) missing.push("a role");
  if (!password) missing.push("a temporary password");
  listMissing(missing);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "The email address is not valid.");
  if (!ROLES.includes(role)) throw new HttpError(400, "Role must be admin, editor or viewer.");
  if (password.length < 8) throw new HttpError(400, "The temporary password needs at least 8 characters.");
  const exists = await pool.query("select 1 from users where email = $1", [email]);
  if (exists.rowCount) throw new HttpError(400, "Someone already has that email.");
  const hash = await bcrypt.hash(password, 10);
  const q = await pool.query("insert into users(email, name, role, pass_hash, must_change) values ($1,$2,$3,$4,true) returning id, email, name, role, must_change, created_at", [email, name, role, hash]);
  res.status(201).json(q.rows[0]);
});
async function adminsLeft(exceptId) {
  const r = await pool.query("select count(*)::int as n from users where role = 'admin' and id <> $1", [exceptId]);
  return r.rows[0].n;
}
app.put("/api/users/:id", auth, admins, async (req, res) => {
  const id = Number(req.params.id);
  const name = str(req.body?.name, 120);
  const role = str(req.body?.role, 10);
  if (!name) listMissing(["a name"]);
  if (!ROLES.includes(role)) throw new HttpError(400, "Role must be admin, editor or viewer.");
  if (role !== "admin" && (await adminsLeft(id)) === 0) throw new HttpError(400, "Keep at least one admin.");
  const q = await pool.query("update users set name = $1, role = $2 where id = $3 returning id, email, name, role, must_change, created_at", [name, role, id]);
  if (!q.rowCount) throw new HttpError(404, "That user no longer exists.");
  res.json(q.rows[0]);
});
app.post("/api/users/:id/reset", auth, admins, async (req, res) => {
  const password = String(req.body?.password || "");
  if (password.length < 8) throw new HttpError(400, "The temporary password needs at least 8 characters.");
  const hash = await bcrypt.hash(password, 10);
  const q = await pool.query("update users set pass_hash = $1, must_change = true where id = $2 returning id", [hash, Number(req.params.id)]);
  if (!q.rowCount) throw new HttpError(404, "That user no longer exists.");
  res.json({ ok: true });
});
app.delete("/api/users/:id", auth, admins, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) throw new HttpError(400, "You can't delete your own account.");
  if ((await adminsLeft(id)) === 0) throw new HttpError(400, "Keep at least one admin.");
  const q = await pool.query("delete from users where id = $1", [id]);
  if (!q.rowCount) throw new HttpError(404, "That user no longer exists.");
  res.json({ ok: true });
});

// ---------- health ----------
app.get("/api/health", async (req, res) => {
  await pool.query("select 1");
  res.json({ ok: true });
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

// One error handler for everything.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ConfigError) {
    console.error(err.message);
    return res.status(500).json({ error: err.message });
  }
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "The request was not valid JSON." });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server. Try again." });
});

export default app;

// Local run: `npm run dev` serves the pages too (on Vercel, public/ is served by the CDN).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
  app.use(express.static(root, { extensions: ["html"] }));
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Export pump RCM tool on http://localhost:${port}`));
}
