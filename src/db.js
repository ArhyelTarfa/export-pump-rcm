import pg from "pg";
import bcrypt from "bcryptjs";
import { DEFAULT_SETTINGS, SEED_TESTS, SEED_VIBRATION, SEED_RCM } from "./seed.js";

// Dates come back as "YYYY-MM-DD" strings and numerics as numbers.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));

// A setup problem the admin can fix (missing environment variable). Shown as is.
export class ConfigError extends Error {}

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

const SCHEMA = `
create table if not exists users(
  id serial primary key,
  email text unique not null,
  name text not null,
  role text not null check (role in ('admin','editor','viewer')),
  pass_hash text not null,
  must_change boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists settings(key text primary key, value jsonb not null);
create table if not exists meta(key text primary key, value text);
create table if not exists rounds(
  id serial primary key,
  date date not null,
  time text,
  recorded_by text,
  created_by int references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists round_pumps(
  id serial primary key,
  round_id int not null references rounds(id) on delete cascade,
  pump text not null,
  status text not null,
  discharge numeric, suction numeric,
  oil text, packing text, belts text, noise text,
  bearing_temp numeric,
  dampener text, other_leaks text, remarks text,
  unique (round_id, pump)
);
create table if not exists vib_readings(
  id serial primary key,
  round_id int references rounds(id) on delete cascade,
  date date,
  pump text not null,
  point text not null,
  vel_v numeric, vel_h numeric, vel_a numeric,
  acc_v numeric, acc_h numeric,
  source text
);
create table if not exists tests(
  id serial primary key,
  date date not null,
  pump text not null,
  state text not null default 'Running',
  flow_bph numeric,
  efficiency numeric,
  reading_type text not null default 'Routine',
  bearing_temp numeric,
  dampener_psi numeric,
  note text,
  created_by int references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists rcm(
  id serial primary key,
  ord int not null,
  part text, func text, how_fails text, failure_mode text, cause text, effect text,
  consequence text, warning text, task text, task_type text, interval text, who text, record_on text
);
create index if not exists rounds_date on rounds(date);
create index if not exists tests_pump_date on tests(pump, date);
create index if not exists vib_pump on vib_readings(pump, date);
`;

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function setup() {
  if (!process.env.DATABASE_URL) throw new ConfigError("The server is not set up yet: DATABASE_URL is missing. Connect a Postgres database to the Vercel project.");
  await tx(async (c) => {
    // One instance at a time creates tables and loads the starting data.
    await c.query("select pg_advisory_xact_lock(424201)");
    await c.query(SCHEMA);

    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await c.query("insert into settings(key, value) values ($1, $2) on conflict (key) do nothing", [key, JSON.stringify(value)]);
    }

    const seeded = await c.query("select 1 from meta where key = 'seeded'");
    if (!seeded.rowCount) {
      for (const t of SEED_TESTS) {
        await c.query(
          "insert into tests(date, pump, state, flow_bph, efficiency, reading_type, note) values ($1,$2,$3,$4,$5,$6,$7)",
          [t.date, t.pump, t.state, t.flow_bph, t.efficiency, t.reading_type, t.note]
        );
      }
      for (const v of SEED_VIBRATION) {
        await c.query(
          "insert into vib_readings(date, pump, point, vel_v, vel_h, vel_a, acc_v, acc_h, source) values (null,$1,$2,$3,$4,$5,$6,$7,'Route report')",
          [v.pump, v.point, v.vel_v, v.vel_h, v.vel_a, v.acc_v, v.acc_h]
        );
      }
      for (const r of SEED_RCM) {
        await c.query(
          `insert into rcm(ord, part, func, how_fails, failure_mode, cause, effect, consequence, warning, task, task_type, interval, who, record_on)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [r.ord, r.part, r.func, r.how_fails, r.failure_mode, r.cause, r.effect, r.consequence, r.warning, r.task, r.task_type, r.interval, r.who, r.record_on]
        );
      }
      await c.query("insert into meta(key, value) values ('seeded', now()::text)");
    }

    const users = await c.query("select count(*)::int as n from users");
    if (users.rows[0].n === 0) {
      const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
      const pass = process.env.ADMIN_PASSWORD || "";
      if (!email || pass.length < 8) {
        throw new ConfigError("The server is not set up yet: set ADMIN_EMAIL and ADMIN_PASSWORD (8 or more characters) to create the first admin, then redeploy.");
      }
      const hash = await bcrypt.hash(pass, 10);
      await c.query("insert into users(email, name, role, pass_hash) values ($1, $2, 'admin', $3)", [email, process.env.ADMIN_NAME || "Administrator", hash]);
    }
  });
}

let readyPromise = null;
export function ready() {
  if (!readyPromise) {
    readyPromise = setup().catch((e) => {
      readyPromise = null; // try again on the next request
      throw e;
    });
  }
  return readyPromise;
}
