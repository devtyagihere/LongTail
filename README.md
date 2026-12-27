# Longtail

A browser trivia game where every correct answer counts and the rarest one wins.
"Name a country that borders France": *Spain* is worth 10, *Andorra* 60, *Suriname* 100.

Inspired by the core loop of [Krillion.io](https://krillion.io/), with its own name, look,
code and questions. Its rules were checked against the live site after the first build:
[`docs/reference-analysis.md`](docs/reference-analysis.md) lists what matches, what
differs on purpose and what was not observed.

![Home screen](docs/screenshots/home.png)

| After a round | Fuse |
|---|---|
| ![Scores after a four-player round](docs/screenshots/reveal.png) | ![The Fuse format](docs/screenshots/fuse.png) |

## What is in it

- **Modes:** Daily Challenge, Solo, private rooms with 4-letter codes, public matchmaking,
  Custom (categories, difficulty, rounds, time) and Practice.
- **Two multiplayer formats:** *Rounds* (everyone answers at once, matching answers
  "clash" and score half) and *Fuse* (take turns before a hidden fuse blows).
- **522 original prompts** with over 12,000 accepted answers in ten categories, each with a
  difficulty, alternative spellings and an explanation.
- **Server-authoritative play:** timers, answer checking and scoring happen on the server.
  Answer lists reach the browser only after a round ends.
- Reconnection, host hand-over, rematches, leaderboards, match history, statistics,
  achievements, shareable results, question reports and an admin panel.
- Guest play with no sign-up; optional Google sign-in. Synthesised sound with mute,
  confetti, reduced-motion support, desktop and phone layouts.

## Quick start

Requires Node.js 22.12 or newer. No database install is needed.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The game server runs on port 4000 and keeps its data in an
embedded Postgres ([PGlite](https://pglite.dev)) under `apps/server/.data`. The question
bank is loaded on first start.

To try multiplayer alone, open a second browser profile or a private window: each gets its
own guest account. To play from a phone on the same Wi-Fi, start with
`DEV_ORIGINS=<your-computer-ip> npm run dev` and open `http://<your-computer-ip>:3000`.

### Using real PostgreSQL

```bash
docker compose up -d
```

```bash
echo "DATABASE_URL=postgres://longtail:longtail@localhost:5432/longtail" >> .env
```

```bash
npm run db:migrate && npm run seed
```

The server also applies the schema and adds missing questions on every start, so these two
commands are only needed to prepare a database ahead of time, or to refresh core questions
after editing the JSON files (`seed` never overwrites questions changed in the admin panel).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Server and web app with reload |
| `npm run build` | Production build of both |
| `npm start` | Run the production build (ports 4000 and 3000) |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Browser tests with several players (build first) |
| `npm run typecheck` | TypeScript in every package |
| `npm run validate:questions` | Check the question bank |
| `npm run db:migrate` / `npm run seed` | Schema / core questions |

## Configuration

Server settings come from `.env` ([`.env.example`](.env.example)); web settings from
`apps/web/.env.local` ([`apps/web/.env.example`](apps/web/.env.example)).

| Variable | Needed | Purpose |
|---|---|---|
| `SESSION_SECRET` | production | Signs login tokens (16+ characters) |
| `CLIENT_ORIGIN` | production | Web app address(es) allowed to connect |
| `DATABASE_URL`, `DATABASE_SSL` | production | PostgreSQL connection |
| `ADMIN_TOKEN` | optional | Turns on `/admin` |
| `GOOGLE_CLIENT_ID` | optional | Turns on Google sign-in |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | optional | Turns on the question generator |
| `NEXT_PUBLIC_SERVER_URL` (web) | production | Address of the game server |

### Google sign-in

Create an OAuth 2.0 **Web application** client in Google Cloud Console, add your web app's
address to *Authorised JavaScript origins*, and set `GOOGLE_CLIENT_ID` on the server. The
button then appears on the profile page. Signing in keeps the guest's history.

## Rules and scoring

| Tier | Herd | Decoy | Solid | Scarce | Cult | Longtail |
|---|---|---|---|---|---|---|
| Points | 10 | 15 | 30 | 60 | 85 | 100 |

- Every prompt has exactly one Longtail: the single 100-point answer.
- Seven prompts, 25 seconds each (both adjustable in custom games).
- Wrong guesses are free but rate limited; the first accepted answer locks in. A typed
  draft is submitted when the clock runs out.
- Streak: +5 for each consecutive answered round, up to +25.
- Clash (rooms): identical answers score half for everyone who gave them.
- Ties: best single answer, then total answering time.
- Fuse: a hidden 10–30 second fuse shared by the room; whoever receives it gets at least
  8 seconds. Answer points fill a meter, and each 600 earns a spare life (five at most).
- Typos are forgiven in longer words, but never turn one real answer into another.

## Questions

The bank lives in [`data/questions`](data/questions), one JSON file per category:

```json
{
  "category": "science",
  "questions": [
    {
      "id": "sci-noble-gas",
      "difficulty": "medium",
      "prompt": "Name a noble gas",
      "explanation": "The noble gases fill group 18 of the periodic table.",
      "tiers": { "1": ["Helium|He", "Neon|Ne"], "5": ["Xenon|Xe", "Radon|Rn"] }
    }
  ]
}
```

Keys of `tiers` run from 1 (most obvious) to 6. Text after `|` is an accepted alternative.

**Importing more.** In `/admin` → *Import & export*, upload JSON or CSV, check it (a dry run
lists problems by row), then import. Accepted shapes:

- the JSON above, or an array of `{category, difficulty, prompt, explanation, answers: [{answer, aliases, tier}]}`;
- classic one-answer JSON: `{category, question, correct_answer, alternatives: [], explanation}`;
- CSV with one row per answer: `category,difficulty,prompt,explanation,answer,aliases,tier`;
- CSV with one row per question: `category,difficulty,prompt,explanation,tier1,...,tier6` (answers split by `;`).

**Reports.** Players can report any prompt. A "my answer should count" report can be
accepted in one click, which adds the answer at the tier you choose.

**Question generator (optional).** With `ANTHROPIC_API_KEY` set, the admin panel can ask
Claude for new prompts. Drafts are schema-checked, compared with existing prompts, then
fact-checked by a second independent request. Survivors wait in a review queue: **nothing
is published until you approve it**. API use is billed to your account, and the default
model (`claude-opus-5-6`) requires 30-day data retention on the organisation. Requests
opt in to Anthropic's server-side fallback model if one is declined.

The bundled questions were written for this project, checked mechanically (structure,
duplicates, matching) and proofread once by their author. Their facts have **not** been
independently fact-checked, and tiers are editorial judgement rather than play data. Use
reports and the admin panel to correct them.

## Architecture

```
apps/web      Next.js 16, React 19, Tailwind 4, Framer Motion, Socket.IO client
apps/server   Express 5 and Socket.IO; game engine, REST API, PostgreSQL
packages/shared  types, zod schemas and scoring constants used by both
data/questions   the bank        e2e/  multi-browser tests
```

- `apps/server/src/game` holds the rules: `rounds.ts` (also solo, daily, practice),
  `fuse.ts`, `room.ts` (seats, host, reconnection), `manager.ts` (codes, matchmaking).
- Every socket event is validated with the shared zod schemas and rate limited.
- Clients receive a personalised snapshot of the room on each change, so a reconnecting
  player is brought up to date by the same message everyone else gets.
- Database schema: [`apps/server/db/schema.sql`](apps/server/db/schema.sql).

## Deployment

The web app suits Vercel. The game server holds live connections and in-memory rooms, so it
needs a long-running host such as Render or Railway. Free tiers and their limits change;
check current terms.

### 1. Database

Create a PostgreSQL database (for example on Supabase or Neon) and copy its connection
string. Set `DATABASE_SSL=no-verify`, or `true` with the provider's certificate in
`DATABASE_CA` for verified TLS. On Supabase, use the **session** pooler or a direct
connection.

### 2. Game server

**Render:** *New → Blueprint*, pick this repository ([`render.yaml`](render.yaml)), then fill
in `DATABASE_URL` and `CLIENT_ORIGIN`. A free instance sleeps when idle; waking takes a
while and ends any rooms that were open.

**Railway:** create a service from the repository ([`railway.json`](railway.json) builds the
Dockerfile), then set `DATABASE_URL`, `CLIENT_ORIGIN`, `SESSION_SECRET`, `ADMIN_TOKEN` and
`DATABASE_SSL` as needed.

**Any container host:** `docker build -f apps/server/Dockerfile -t longtail-server .`

### 3. Web app

On Vercel, import the repository, set **Root Directory** to `apps/web`, and add
`NEXT_PUBLIC_SERVER_URL=https://<your-server>`. Then set the server's `CLIENT_ORIGIN` to the
Vercel address. `NEXT_PUBLIC_*` values are built in, so redeploy after changing one.

### Scaling note

Run **one** server instance. Rooms live in memory; more instances would need sticky
sessions, a Socket.IO adapter and shared room state. A restart ends games in progress
(finished games, daily progress and accounts are in the database).

## Testing

```bash
npm test
```

Covers matching, scoring, selection without repeats, the question bank, imports, rooms,
game progression for every mode, sockets, the REST API, sign-in and the generator. Set
`TEST_DATABASE_URL` to a PostgreSQL server where databases may be created to run the
integration tests against real Postgres.

```bash
npm run build && npm run test:e2e
```

Drives several separate browser sessions: a three-player room (shared state, Clash,
reconnecting mid-game, rematch, kick, host hand-over), quick play, Fuse, the daily
challenge, custom and practice games, and the admin flow. Needs Chromium for Playwright
(`npx playwright install chromium`), or point `PLAYWRIGHT_CHROMIUM_PATH` at one.

## Known limits

- Answer lists are far smaller than Krillion.io's (about 24 per prompt), so some fair
  answers will be rejected; reports are the safety net.
- Krillion.io's Puffer Party was matched from its FAQ and page scripts, not by playing it.
- Guests are tied to one browser unless they sign in.
- Google sign-in was tested with a locally signed stand-in token, not with Google itself.
- The question generator was tested against a stub, not the live API.
