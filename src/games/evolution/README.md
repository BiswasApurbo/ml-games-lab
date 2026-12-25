# Evolution Arena

A genetic-algorithm game. Creatures steered by small neural networks look for food and avoid predators. The fittest
breed, and you decide how.

Route: `/games/evolution-arena`

## How to play

- Pick a mission and reach the target **average** fitness before the generations run out, or open the sandbox.
- Adjust mutation rate and population. Food and predators are fixed in missions and free in the sandbox.
- Click or tap the arena to drop up to five pieces of food per generation. Pick a creature to watch its brain.
- **Duel the champion**: steer the white creature with arrow keys, WASD, or by holding a finger or mouse button on the
  arena. Eat more than the best creature you evolved in 30 seconds. The clock starts when you first move.
- Keyboard: focus the arena, move the cursor with the arrow keys, and press Enter to drop food or watch a creature.
- Shortcuts: P pauses, G finishes the generation, 1 to 4 set the speed, and C starts a duel.
- **Copy link to this setup** shares the mission, seed, population, and mutation rate. The daily challenge uses a seed
  made from the date. A run resumes from the start of the generation you left.

Score: 1,000 for completing a mission plus 100 per unused generation.

## Algorithm

| Part      | Detail                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| Brain     | 10 inputs, 8 hidden nodes, 2 outputs, tanh throughout. 106 weights.                                          |
| Inputs    | Direction and closeness of the nearest food and nearest predator, closeness of three wall directions, energy |
| Fitness   | 10 per food eaten + 1 per second survived, up to 20 seconds                                                  |
| Selection | Tournament of 4                                                                                              |
| Crossover | Uniform: each weight comes from either parent with equal chance                                              |
| Mutation  | Each weight is nudged with the chosen probability (Gaussian, standard deviation 0.6), limited to ±6          |
| Elitism   | The best 2 survive unchanged                                                                                 |
| Time step | Fixed at 1/60 s, so results do not depend on frame rate                                                      |

The same seed and settings replay the same run. Dropping food or changing a setting mid-run changes what follows.

## Limitations

- Creatures are handed the direction of the nearest food. They evolve a response, not vision.
- Fitness depends partly on luck, so the curves are noisy.
- The network's shape is fixed. Only the weights evolve.
- At 64x, a slow device may run below the labelled speed. The results are the same.

## Files

`genome.ts` network and genetic operators, `world.ts` simulation, `engine.ts` missions, duels, and saves, `share.ts`
links and daily challenge, `achievements.ts` goals, `render.ts` drawing, `*.test.ts` tests.

Run and test instructions are in the [main README](../../../README.md).
