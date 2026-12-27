# Reference analysis: Krillion.io

## How it was checked

The game was first built without access to `krillion.io`, from search summaries of
third-party guides. Access was allowed afterwards (26 December 2026), and the rules below
were then checked against the live site and the game adjusted to match:

- read the home page, "How to play" and FAQ pages;
- played one seven-prompt **Unlimited** game in a headless browser, including a wrong
  guess, a timeout, an unsent answer at the deadline and the end screen;
- read the Puffer Party default settings from the public page scripts.

**Not observed:** Puffer Party in play (its server, `party.krillion.io`, was still
blocked), the Daily Dive itself (not played, to leave its player statistics alone), themed
packs, sound.

No source code, branding, art, prompts or answer lists were copied into this project.

## Mechanics: original and Longtail

| Mechanic | Krillion.io | Longtail | Checked by |
|---|---|---|---|
| Format | Open prompts ("Name a …"), typed answers | Same | Played |
| Game length and clock | 7 prompts, 25 s each, short countdown first | Same by default; custom games allow 3–15 and 10–60 s | Played |
| Wrong guess | "no echo. try again": free, text stays in the box | Same, plus rate limiting | Played |
| Lock-in | The first accepted answer ends the prompt | Same | Played |
| Deadline | An unsent answer in the box is submitted; nothing typed scores 0 | Same | Played |
| Tiers | 10, 15 ("too clever"), 30, 60, 85, 100 | Same values, original names | Played |
| Top answer | **One** 100-point answer per prompt; other deep answers score 85 | Same (changed after the check) | Played, FAQ |
| Maximum | 700: no streak bonus or multiplier | **Differs:** streak bonus, as the brief asked | How to play |
| Verdict bands | By total: up to 150, 151–250, 251–350, 351–449, 450+ | Same bands, original wording (changed after the check) | Played |
| Between prompts | Only your answer and tier | **Differs:** every accepted answer and an explanation, as the brief asked | Played |
| End screen | Score out of 700, percentile curve, depth log, every answer per round on tap | Score, rarity strip, round by round; percentile for the Daily only | Played |
| Theme | Pixel-art ocean; each point is 10 m of depth | **Not copied:** dark distribution-curve design | Played |
| Rarity source | Datasets, familiarity counts, model help and manual passes | Written and tiered by hand | FAQ |
| Answer lists | Very large (hundreds for "Name a hot drink") | **Much smaller:** about 24 per prompt | Played |
| Daily | One per day, one attempt, shared prompts | Same, with leaderboard | How to play |
| Other modes | Unlimited, archive, themed packs | Solo, Custom, Practice; no archive or packs | Home page |

## Multiplayer

The original's live multiplayer is **Puffer Party** only; its FAQ says multiplayer for the
main game is planned for later.

| Puffer Party (from FAQ and page scripts) | Longtail "Fuse" |
|---|---|
| Hidden shared fuse of 10–30 s | Same (changed after the check) |
| Whoever receives it has at least 8 s | Same (changed after the check) |
| 2 lives by default, spare lives up to 5 | Same; hosts choose 1–3 starting lives |
| Each answer's points fill a meter; 600 earns a spare life | Same (changed after the check) |
| 2–16 players, quick play by table size | 2–12 players, one quick-play queue |
| Last one floating wins | Same |

Longtail's **Rounds** format (everyone answers the same prompts live, identical answers
"clash" and score half, ties broken by best answer) is this project's own design for the
brief's multiplayer requirement. It is not a copy of anything on the original.

## Deliberate additions requested for this project

Streak bonuses, immediate answer lists, achievements, match history, question reporting,
an admin panel, imports and an optional AI question generator.
