# Export Pump RCM web tool

A web tool for the five crude shipping pumps P-101A to P-101E at Ogbele flowstation. It replaces the Export Pump RCM Toolkit (Excel):

- Maintenance personnel type in the twice-daily round sheet (operator checks, condition monitoring and vibration) and the monthly volumetric test sheet.
- The tool shows one decision per pump, using the same rules as the toolkit's Decision dashboard.
- Excel is used only for exports.

SAP stays the system for notifications, work orders, parts and maintenance history.

## What is in this folder

| Path | What it is |
| --- | --- |
| `src/index.js` | The API (Express 5). On Vercel it runs as one Vercel Function. |
| `src/db.js` | Database connection, table creation and the one-time load of the starting data |
| `src/seed.js` | Starting data from the toolkit: 5 test dates, the vibration route report, the RCM worksheet, default settings |
| `public/` | The pages: `index.html`, `styles.css`, `app.js`, the Aradel logo, and the Excel export library in `vendor/` |
| `vercel.json` | Security and caching headers |
| `.env.example` | The settings the server needs |

There is no build step. The pages are plain HTML, CSS and JavaScript, and the charts are hand-written SVG.

## Put it online (GitHub and Vercel)

1. **Push this folder to a new GitHub repository.** Leave out `node_modules` and `.env`; the `.gitignore` file already does this.
2. **Import the repository into Vercel** at [vercel.com/new](https://vercel.com/new). Vercel recognises the Express app; keep the default settings.
3. **Add a database.** In the Vercel project, open Storage (the Marketplace) and add Postgres from Neon or Supabase, then connect it to this project. This sets `DATABASE_URL`.
4. **Add the environment variables** under Settings > Environment Variables:
   - `JWT_SECRET`: 32 or more random characters (for example the output of `openssl rand -hex 32`)
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8 or more characters): the first admin account
   - `ADMIN_NAME` (optional)
5. **Redeploy**, then open the site and sign in as the admin.
   - On the first sign-in the server creates the tables and loads the starting data.
   - After that, changing `ADMIN_PASSWORD` in Vercel does nothing. Change the password in the tool instead.
6. **Add users** under Settings > Users. Each user gets a temporary password and sets their own at first sign-in.
   - Admin: everything, including settings and users
   - Editor: types in rounds and tests
   - Viewer: reads, prints and exports

After this, every push to GitHub redeploys the site automatically.

Before going live:

- **Plan:** Vercel's free Hobby plan is for personal, non-commercial use. A company tool needs a Pro plan or an Aradel-owned account.
- **Approval:** plant readings will be stored with Vercel and the database provider, so confirm both points with IT.

## Run it on your own computer

You need Node.js 20 or newer and a Postgres database.

```bash
cp .env.example .env      # then fill in DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run dev               # opens on http://localhost:3000
```

## Settings worth checking after the first sign-in

All of these are under Settings and come from the toolkit:

- **Trigger levels:** overhaul below 60%, inspect below 75%, watch below 85%, after repair at least 90%, bearing housing maximum 80 °C.
- **Rated flow:** 179 BPH per pump.
- **Vibration limits:** 4.5 / 7.1 mm/s (ISO 20816-3, as commonly quoted). Confirm them against the standard.
- **Acceleration limits:** blank until they are set from the pumps' own baseline.
- **Volumetric test interval:** 1 month.
- **Dropdown lists:** the first option in each round list is the normal one.
- **Measuring points:** the route report fills only four. Remove the two gearbox output points if they are not measured.

## Starting data

The server loads this data once, the first time it runs against an empty database:

- **Volumetric tests:** 24 efficiency readings on 07-Dec-2023, 05-Mar-2024, 27-Apr-2025, 15-Jul-2025 and 28-Apr-2026. P-101A is recorded down on 28-Apr-2026 with a defective shaft bearing.
- **Vibration readings:** 16 from the condition monitoring route report (P-101B to P-101E). The report has no date, so they show as "Route report, undated".
- **RCM worksheet:** the 12 failure modes.

There is no simulated data, and the round history starts empty.
