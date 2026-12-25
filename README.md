# ML Games Lab

Three playable browser games built on real machine-learning algorithms. Everything is written in TypeScript with no
machine-learning library, and it all runs in the browser: no backend, no API keys, no data fetching.

| Game                | Algorithm                                    | Route                        | Notes                                    |
| ------------------- | -------------------------------------------- | ---------------------------- | ---------------------------------------- |
| Evolution Arena     | Genetic algorithm + neural networks          | `/games/evolution-arena`     | [README](src/games/evolution/README.md)  |
| Fool the Classifier | Multilayer perceptron + adversarial examples | `/games/fool-the-classifier` | [README](src/games/classifier/README.md) |
| RL Rescue           | Tabular Q-learning                           | `/games/rl-rescue`           | [README](src/games/rl/README.md)         |

## Screenshots

**Evolution Arena**

![Creatures foraging in the arena, with fitness controls and a live network diagram](docs/screenshots/evolution-arena.png)

**Fool the Classifier**

![A handwritten 5 altered so that the network reads it as a 3](docs/screenshots/fool-the-classifier.png)

**RL Rescue**

![A robot's rescue route through a maze, over a heatmap of learned values](docs/screenshots/rl-rescue.png)

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

| Command             | What it does                                   |
| ------------------- | ---------------------------------------------- |
| `npm run dev`       | Development server                             |
| `npm test`          | Unit tests (Vitest)                            |
| `npm run typecheck` | TypeScript                                     |
| `npm run lint`      | ESLint                                         |
| `npm run build`     | Production build                               |
| `npm run check`     | All of the above except the development server |

## Deploy to Vercel

1. Go to https://vercel.com/new and import this repository.
2. Keep the detected settings (framework: Next.js) and choose Deploy.

No environment variables are needed. To make link previews use a custom domain, set `NEXT_PUBLIC_SITE_URL` to it, for
example `https://games.example.com`. Otherwise Vercel's production address is used.

## How the code is organised

```
src/app/          Routes, metadata, 404 page, link-preview images
src/components/   Shared controls, tips, progress panels, line chart, page frame
src/lib/          Seeded randomness, animation, storage, adaptive quality, engine-to-React bridge
src/games/<game>/ One folder per game
scripts/          Training script for the digit classifier
```

Each game has the same layers:

- **Core logic** is plain TypeScript with no React or canvas, so it can be tested directly.
- **`engine.ts`** owns the game's state and rules. It changes at frame rate and publishes a snapshot when the interface
  needs to update, so React does not re-render 60 times a second.
- **`share.ts`** and **`achievements.ts`**, where present, hold link formats and goals as testable functions.
- **`render.ts`** draws the state on a canvas.
- **The `.tsx` component** connects controls and input to the engine.

## Decisions

The brief left some things open. These are the choices made.

- **Missions as well as sandboxes.** Watching an algorithm run is not a game, so each one has goals, limits, scores, and
  ways to lose.
- **A duel in Evolution Arena.** Steering a creature against the evolved champion makes its skill obvious within seconds.
- **MNIST plus generated digits.** The classifier learns from real handwriting and from strokes drawn by the game's own
  brush. Its accuracy is measured only on real digits it never saw.
- **The crop is locked in Fool mode.** Otherwise a stray dot would shrink the digit and win without a real attack.
- **Supplies are part of the robot's state.** Collectable rewards would otherwise break the assumption behind
  Q-learning. This limits a maze to four.
- **Everything saved stays in the browser** (`localStorage`). There is no account, leaderboard, or tracking.

## Upgrade decisions

The second version aimed to make the games easier to start, smoother, and more robust.

**Easier to start**

- One button starts the next unfinished mission. RL Rescue begins training at once.
- Tips appear one at a time and move on when you do what they describe. They can be skipped and do not come back.
- In a first Draw game, and after resuming one, the clock waits for your first stroke.
- Results explain how the score adds up.

**Smoother**

- Canvases are redrawn only while something moves. Paused games used to redraw 60 times a second.
- "Step one generation" is computed over several frames, with exactly the same result.
- If frames get slow, canvas resolution and effects are lowered. The simulation never is, because fewer creatures would
  mean different results.
- Creatures glide between simulation steps on fast displays.

**Input and accessibility**

- Swiping over the arena scrolls the page on phones; a tap drops food. In a duel, touch steers.
- Single-key shortcuts can be turned off, since they can clash with assistive tools.
- Negative weights are dashed and bad cells are striped, so neither depends on colour.

**More to do**

- Links carry a seed and settings, or a whole maze. Simulation maths uses only operations that every browser rounds the
  same way, so a seed gives the same run everywhere.
- Runs, training, and progress are saved automatically, along with up to six mazes. Both daily challenges are generated
  from the date.
- Achievements, the last ten results, copyable summaries, and optional sound, which is off by default.

**Harder to break**

- Saved data and links are fully checked before use. Damaged data is ignored.
- Each game has its own error screen with a restart button. Games pause when the tab is hidden.

### Measured results

Production builds of the first version (`07cab31`) and this one, on one Mac, in headless Chromium at 1280 × 860 with the
CPU slowed four times. Ranges cover four runs before and five after. Your numbers will differ.

| Measure                                              | Before             | After                                  |
| ---------------------------------------------------- | ------------------ | -------------------------------------- |
| Main thread busy, Evolution Arena paused             | 16 to 30%          | 1 to 4%                                |
| Main thread busy, RL Rescue paused                   | 10 to 23%          | 1 to 4%                                |
| Longest task during "Step one generation"            | 72 to 120 ms       | Under 50 ms in four runs, 53 ms in one |
| Frame rate at normal speed                           | 60 fps             | 60 fps                                 |
| Frame rate at 64x                                    | 60 fps             | 58.7 to 59.7 fps                       |
| Scripts for Evolution Arena / Classifier / RL Rescue | 156 / 172 / 154 KB | 171 / 185 / 170 KB                     |
| Interactive after loading from localhost, all games  | 121 to 212 ms      | 117 to 237 ms                          |

What did not improve: frame rate was already at the display limit, scripts grew by 13 to 16 KB because of the new
features, and a game that is running uses about as much CPU as before, or slightly more. At 64x, the dip comes from
showing the result when a mission ends.

### Tried and dropped

- **A faster creature simulation.** It ran about 30% faster in a Node benchmark, but fast-forward speed in the browser
  did not change, so it is not counted as an improvement. The rewrite stayed because it makes seeds portable.
- **Slanted stripes on bad maze cells.** They raised CPU use by about a third at Fast speed. Level bars do the same job
  for a fraction of that.
- **Seeds for RL Rescue training.** A maze link shares the maze and settings. Each training run is random on purpose.

## Left out

- **A readability check in Fool mode.** Software cannot reliably judge whether a person can still read an altered digit.
  The change budget stands in for it.
- **Saving in the middle of a digit or generation.** A resumed run restarts the current digit, generation, or episode.

## Credits

The digit classifier was trained on part of the MNIST database by Yann LeCun, Corinna Cortes, and Christopher J.C.
Burges, using the 10,000-digit copy in the [`mnist`](https://www.npmjs.com/package/mnist) npm package.
`src/games/classifier/held-out.fixture.json` contains downsampled MNIST digits for the tests.
