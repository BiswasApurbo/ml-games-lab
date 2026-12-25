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
src/components/   Shared buttons, sliders, line chart, page frame
src/lib/          Seeded random numbers, animation loop, engine-to-React bridge
src/games/<game>/ One folder per game
scripts/          Training script for the digit classifier
```

Each game has the same layers:

- **Core logic** is plain TypeScript with no React or canvas, so it can be tested directly.
- **`engine.ts`** owns the game's state and rules. It changes at frame rate and publishes a snapshot when the interface
  needs to update, so React does not re-render 60 times a second.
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
- **Best scores stay in the browser** (`localStorage`). There is no account and no leaderboard.

## Left out

- **A readability check in Fool mode.** Software cannot reliably judge whether a person can still read an altered digit.
  The change budget stands in for it.
- **Sound.** None of the games need it.
- **Saving mazes and populations.** Reloading the page starts fresh.

## Credits

The digit classifier was trained on part of the MNIST database by Yann LeCun, Corinna Cortes, and Christopher J.C.
Burges, using the 10,000-digit copy in the [`mnist`](https://www.npmjs.com/package/mnist) npm package.
`src/games/classifier/held-out.fixture.json` contains downsampled MNIST digits for the tests.
