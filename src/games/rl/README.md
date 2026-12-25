# RL Rescue

A reinforcement-learning game. A robot learns a maze by trial and error, then gets one chance to rescue the survivor.

Route: `/games/rl-rescue`

## How to play

- Pick a mission. Training starts at once, and the number of episodes is limited.
- Adjust learning rate, discount factor, and epsilon decay while it trains. The heatmap shows what it has learned.
- Press **Launch rescue** when you trust it. The robot makes one run with no exploring and no learning. The run
  ends early if the robot is certain to repeat the same moves for ever.
- In the **maze editor**, paint walls, traps, supplies, the start, and the survivor, and train for as long as you like.
- Keyboard in the editor: arrow keys move, Space paints, keys 1 to 6 choose what to paint.
- Shortcuts: P pauses, L launches the rescue, 1 to 4 set the speed, and V shows learned values.
- **Random maze** makes a solvable maze. **Save maze** keeps up to six, and **Copy maze link** shares one with its
  learning settings. The daily maze is generated from the date and allows 150 episodes.
- Training is saved as you go and continues from the last finished episode.

Score: 500 for the rescue, up to 500 for unused training episodes, and 150 per supply collected.

## Algorithm

Tabular Q-learning with an epsilon-greedy policy:

```
Q(s, a) = Q(s, a) + alpha * (r + gamma * max Q(s', ·) - Q(s, a))
```

| Part            | Detail                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------- |
| State           | The robot's cell plus which supplies it has collected                                         |
| Actions         | Up, right, down, left                                                                         |
| Rewards         | Survivor +10, trap −10, supplies +3 (once per episode), every move −0.1                       |
| Episode end     | Survivor, trap, or 234 moves (twice the number of cells)                                      |
| Exploration     | Epsilon starts at 1, is multiplied by the decay after each episode, and never goes below 0.02 |
| Starting values | All zero, with ties broken at random                                                          |

Success rate covers the last 20 training episodes, including random moves. Any edit to the maze erases what was learned.
A breadth-first search checks that the survivor can be reached safely. If not, the editor says so and training is
disabled.

## Limitations

- Learning does not transfer between mazes.
- A table only works for small problems. Each supply doubles its size, so a maze can hold four.
- Moves always succeed. There is no randomness in the maze itself.
- The robot can settle for a good route without finding the best one.

## Files

`maze.ts` grid, presets, and path check, `qlearning.ts` environment and Q-table, `engine.ts` missions and training,
`share.ts` maze links and generator, `save.ts` saved training, `achievements.ts` goals, `render.ts` drawing, `*.test.ts`
tests.

Run and test instructions are in the [main README](../../../README.md).
