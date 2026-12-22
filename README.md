<div align="center">

<img src="public/icon.svg" alt="" width="72">

# CALLOUT: the esports booth game that trains comms

**Read the call. Find the spot. Clutch it. A 75-second, mouse-only booth game: a teammate calls a zone, and you hit only the enemies there, while ignoring old info and your own team. The zone names vanish after 20 seconds, and in the clutch phase calls change mid-sentence.**

Cloud9 x JetBrains: Sky's The Limit 2026 · Category 3: Event Mini Game · TypeScript · Canvas · IntelliJ IDEA · 42 unit tests + browser tests + soak test

[**▶ Play it now (browser)**](https://tushararorata.github.io/callout/) ·
[**Leaderboard screen**](https://tushararorata.github.io/callout/board.html) ·
[**Demo video**](#) ·
[**Pitch deck**](docs/CALLOUT-Pitch.pdf)

<a href="https://tushararorata.github.io/callout/">
  <img src="docs/img/gameplay.gif" alt="CALLOUT gameplay: the comms banner calls a zone, the crosshair moves to the red targets in that zone and hits them, points float up" width="820">
</a>

<sub>Real gameplay, recorded from the game by <a href="scripts/make-media.ts"><code>scripts/make-media.ts</code></a> with the built-in simulated player.</sub>

</div>

---

## Contents

1. [The problem](#1-the-problem)
2. [What CALLOUT does](#2-what-callout-does)
3. [See it](#3-see-it)
4. [Try it in 60 seconds](#4-try-it-in-60-seconds)
5. [Running it at a booth](#5-running-it-at-a-booth)
6. [How it works](#6-how-it-works)
7. [Results: tests, soak test and score calibration](#7-results-tests-soak-test-and-score-calibration)
8. [How JetBrains tools were used](#8-how-jetbrains-tools-were-used)
9. [Project layout](#9-project-layout)
10. [Honest limits and next steps](#10-honest-limits-and-next-steps)

---

## 1. The problem

A booth game has to work for a fan who has two minutes and has never seen it before, and for the staff who run it all day. The challenge brief ([Submission Specifics, Category 3](https://cloud9.devpost.com/details/submission-specifics)) asks for exactly that:

| Cloud9's booth requirement | How CALLOUT meets it | Evidence |
|---|---|---|
| A session "ideally under 3 minutes" with high replayability | 3 s countdown + **75 s** run + results ≈ **1 min 40 s** per fan. A new call pattern every run | `RULES.runMs` in [`src/engine/rules.ts`](src/engine/rules.ts) |
| Simple controls, no tutorial | **Mouse only**: one click starts, one click per target. Three icons on the attract screen explain it | [`docs/img/attract.png`](docs/img/attract.png) |
| Resets cleanly between players | Every screen times out. A run with no clicks for 15 s is aborted. Results and initials return to the attract screen on their own | [`tests/booth.test.ts`](tests/booth.test.ts): "100 back-to-back sessions leave no state behind" |
| Stays responsive during sustained use | **40 sessions in one tab** with no reload: 60 fps held, memory 2.1 → 2.9 MB | [`docs/data/soak.json`](docs/data/soak.json) |
| Next level: a skill that matters to competitive gamers | Trains **acting on a callout**: read it, find the zone from memory, filter out stale info and teammates | §2 |
| Next level: a local live leaderboard on a second monitor, no Wi-Fi | [`board.html`](board.html) on the second screen, updated live through `BroadcastChannel` + `localStorage`. Works offline | [`e2e/game.spec.ts`](e2e/game.spec.ts) |

Most booth games are a generic aim trainer. But in a real match aim is only half of it. A teammate shouts a callout, and you have a split second to understand it, find the spot, and ignore everything that is not it. CALLOUT makes that skill the game.

## 2. What CALLOUT does

| Phase | Time | What changes | Skill it tests |
|---|---|---|---|
| **Warm-up** | 0–20 s | Zone names are on the map; the called zone flashes | Reading the call |
| **Mid-round** (×1.25) | 20–50 s | **The names disappear.** Up to 2 enemies, split calls ("ONE HELI, ONE TANK") | Map knowledge |
| **Clutch** (×1.5) | 50–75 s | Faster calls, more noise, and **rotate calls**: "TWO VENTS… ROTATE GARDEN!" turns the old targets into stale info | Adapting to new info |

| On screen | Meaning | If you click it |
|---|---|---|
| 🔴 Red circle **in the called zone** | Enemy | **+100 to +250**, faster = more, streak multiplier up to ×2 |
| 🔴 Red circle **anywhere else** | Old information (looks the same on purpose) | **−60** "STALE INFO", streak reset |
| 🔷 Blue diamond | Your teammate (different shape, not only colour) | **−150** "FRIENDLY FIRE", streak reset |

At the end every fan gets a **skill card**: call-to-click time (median ms), accuracy, map recall (calls cleared with the names hidden), best streak, a title (STATIC → LISTENER → ENTRY → SHOTCALLER → IGL → SKY CAPTAIN), and a rank against today's players. Top scores enter three initials with the mouse (▲ ▼ OK).

**Booth tools:** an attract mode that plays itself; a second-screen leaderboard (today's top 10, all-time best, a "now playing" card with the live score and the pace rank); a hidden **operator panel** (`Ctrl+Shift+O`: event name, daily challenge seed, sound, spoken callouts, high-contrast colours, board size, CSV export, clear today, reset, fullscreen); offline support after the first load (service worker); `prefers-reduced-motion` support.

Everything is original: the SKYLINE rooftop map, zone names, art (drawn in code) and sounds (synthesized at runtime with Web Audio). No game company's names, art or audio are used, and no GRID data is used (its licence does not allow publishing derived data).

## 3. See it

| Attract mode | Warm-up: names on | Mid-round: names gone |
|---|---|---|
| ![Attract screen with the CALLOUT title, three how-to icons and CLICK TO PLAY](docs/img/attract.png) | ![Warm-up: the banner says ONE TANK and the red target sits in TANK](docs/img/warmup.png) | ![Mid-round: no zone names on the map, several red targets and a blue teammate](docs/img/mid-round.png) |
| **Clutch: rotate call** | **Skill card** | **Second-screen leaderboard** |
| ![Clutch: banner says ROTATE, the old zone's targets are now stale](docs/img/clutch-rotate.png) | ![Results: score, title, call-to-click ms, accuracy, map recall, best streak, rank today](docs/img/results.png) | ![Leaderboard: today's top 10, now-playing card with the live score](docs/img/leaderboard.png) |

## 4. Try it in 60 seconds

**No install:** open **https://tushararorata.github.io/callout/** and click. For the booth setup, open [`board.html`](https://tushararorata.github.io/callout/board.html) in a second window of the same browser and drag it to the second monitor.

**Run locally** (Node 20+):

```bash
git clone https://github.com/TUSHARARORATA/callout.git
cd callout
npm install
npm run dev          # game at http://localhost:5173, leaderboard at /board.html
npm test             # 42 unit tests
npm run test:e2e     # browser tests + the booth soak test (uses your installed Chrome)
```

In IntelliJ IDEA (or WebStorm), the same commands are shared run configurations in [`.run/`](.run) (Dev server, Unit tests, Browser tests, Build, Typecheck).

## 5. Running it at a booth

1. Open the game full screen on the main monitor (operator panel → Fullscreen, or the browser's kiosk mode).
2. Operator panel → **Open leaderboard screen**, and drag it to the second monitor. Both windows share the browser's local storage, so no network is needed.
3. Set the **event name**. Turn on **Daily challenge** if everyone should face the same calls today (a fair daily leaderboard).
4. End of day: **Export scores (CSV)**, then **Clear today's board** if wanted. The board also rolls over by itself at midnight.

## 6. How it works

```mermaid
flowchart LR
  subgraph Game window
    I[Pointer / Space] --> B[Booth state machine<br/>attract → countdown → play → results → initials]
    B --> R[Run engine<br/>seeded calls, targets, scoring]
    R --> V[Canvas renderer<br/>+ Web Audio sounds]
    B --> L[(Leaderboard<br/>localStorage)]
  end
  B -- BroadcastChannel: live score, saved, cleared --> S[Second-screen board.html]
  L -- storage event / 5 s poll --> S
```

- **Pure engine, no DOM** ([`src/engine/`](src/engine)): the run, the booth loop and the leaderboard take time as an argument, so tests drive them in milliseconds of fake time.
- **Seeded randomness** (mulberry32): the same seed and the same clicks replay to the same score. With the Daily challenge on, the seed is `event + date`.
- **Simulated players** ([`src/engine/bot.ts`](src/engine/bot.ts)) at three skill levels power the unit tests, the score calibration and the attract-mode demo.
- **Map** ([`src/engine/map.ts`](src/engine/map.ts)): eight polygon zones (one L-shaped and one stepped), with point-in-polygon hit tests. Targets are placed with a margin, so none sits on a border.
- **Fair targets:** stale enemies look exactly like real ones; only the callout tells them apart. Teammates differ by shape as well as colour.

## 7. Results: tests, soak test and score calibration

| Check | Result | Source |
|---|---|---|
| Unit tests (engine, map, scoring, leaderboard, booth loop, settings) | **42 / 42 pass** | `npm test` |
| Browser tests: full loop with live second screen; idle abort; corrupt store | **3 / 3 pass** (Chrome) | [`e2e/game.spec.ts`](e2e/game.spec.ts) |
| Soak: 40 back-to-back sessions in one tab, no reload (15× clock ≈ an hour of booth play) | **40 / 40** back to attract, frame time p50 **16.7 ms**, p95 **17.6 ms**, p99 **18.1 ms**, JS heap **2.1 → 2.9 MB**, **0 errors** | [`docs/data/soak.json`](docs/data/soak.json) |
| Score spread (200 simulated runs per level) | median casual ≈ **8.6k**, regular ≈ **22.6k**, pro ≈ **52k** | used to set the titles in [`src/engine/run.ts`](src/engine/run.ts) |

The soak numbers come from headless Chrome on one MacBook. They show the game does not slow down or leak over many sessions; they are not a guarantee for every booth PC.

## 8. How JetBrains tools were used

| Tool | What it did in this project |
|---|---|
| **IntelliJ IDEA** | The project was opened and edited in IntelliJ IDEA. The npm run configurations in [`.run/`](.run) are committed, so anyone who opens the repo gets one-click Dev server, Unit tests, Browser tests, Build and Typecheck. |
| **JetBrains Air** | Tried for the high-contrast colours option. That session did not produce a change, so the option was written outside Air (see below). We do not claim Air wrote any code here. |

Most of the code, tests and docs were written with an AI coding agent working in a terminal, with every change gated by `npm test`, the typecheck and the browser tests.

## 9. Project layout

| Path | What it is |
|---|---|
| `src/engine/` | Pure game logic: `run.ts` (one run), `booth.ts` (kiosk loop), `leaderboard.ts`, `map.ts`, `rules.ts` (all tuning numbers), `rng.ts`, `bot.ts` |
| `src/ui/` | `render.ts` (canvas), `audio.ts` (Web Audio), `sync.ts` (second screen), `settings.ts`, `palette.ts` (standard and high-contrast target colours) |
| `src/main.ts`, `index.html` | The game page and operator panel |
| `src/board.ts`, `board.html` | The second-screen leaderboard |
| `tests/` | Vitest unit tests |
| `e2e/` | Playwright browser tests and the soak test |
| `scripts/make-media.ts` | Makes the README screenshots and GIF from the real game |
| `.run/` | Shared IntelliJ IDEA / WebStorm run configurations |
| `docs/` | Images, soak data, pitch deck |

## 10. Honest limits and next steps

- **One computer.** The second screen must be a window of the same browser on the same PC (that is how it works offline). Several kiosks sharing one board would need a small local server.
- **Mouse first.** Touch works (pointer events), but the layout is made for a monitor, not a phone.
- **Spoken callouts** use the browser's own voice, so they sound different on each PC and add a little delay. They are off by default; the text banner is the main channel.
- **The titles** are calibrated against simulated players, not yet against real fans at an event. The first booth day should re-tune `TITLES` from the exported CSV.
- **Next:** controller support, a "pro ghost" mode that replays a top run's timings, and team mode (two players, one calls and one shoots).

---

MIT licence. Built by Tushar Arora for Cloud9 x JetBrains: Sky's The Limit 2026. Not affiliated with or endorsed by any game publisher.
