# Implementation plan

**Product:** *Longtail*, a browser trivia game where the answer nobody else thinks of
scores the most. See `reference-analysis.md` for which mechanics come from where.

## 1. Core loop (built first)

1. A prompt with many valid answers ("Name a country that borders France").
2. 25 seconds. Type any answer. Rejected guesses are free; the clock keeps running.
3. The first accepted answer locks. Its tier sets the score.
4. Reveal: where every answer sits on the rarity curve, the full list, a short explanation.
5. Seven rounds, then final results.

| Tier | Herd | Decoy | Solid | Scarce | Cult | Longtail |
|---|---|---|---|---|---|---|
| Points | 10 | 15 | 30 | 60 | 85 | 100 |

Each prompt has exactly one Longtail answer.

Added rules: streak bonus (+5 per consecutive answered round, capped at +25) and, in
rooms, **Clash** (players who give the same answer each get half).

## 2. Architecture

```
packages/shared   types, zod schemas, tiers, settings  (used by both apps)
apps/server       Express REST + Socket.IO, game engine, Postgres
apps/web          Next.js (App Router), Tailwind, Framer Motion
data/questions    the question bank as JSON, one file per category
e2e               Playwright tests with several browser sessions
```

* **Server-authoritative.** Timers, validation, scoring and answer lists live only on the
  server. Clients receive personalised snapshots and never the answers before the reveal.
* **One engine for every mode.** Solo, daily and practice are single-player rooms, so
  reconnection and scoring behave the same everywhere. "Fuse" is a second game type on
  the same room.
* **Database:** PostgreSQL (`DATABASE_URL`). Without it the server uses PGlite (Postgres
  compiled to WebAssembly) so local development needs no database install.
* **Identity:** guest accounts with a signed token; optional Google sign-in that keeps
  guest progress.

## 3. Milestones

1. Shared types and scoring rules.
2. Question bank, validator, answer matching, selection without repeats.
3. Database, repositories, seed.
4. Rooms, game state machines, sockets, matchmaking.
5. REST: auth, daily, leaderboards, history, stats, achievements, reports, admin, import.
6. Web client.
7. Unit and integration tests, multi-browser end-to-end runs.
8. README, deployment files, packaging.
