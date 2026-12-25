import type { Metadata } from "next";
import { GameShell } from "@/components/GameShell";
import { EvolutionArena } from "@/games/evolution/EvolutionArena";
import { GAMES } from "@/lib/games";

const game = GAMES.evolution;

export const metadata: Metadata = { title: game.title, description: game.pitch };

export default function EvolutionPage() {
  return (
    <GameShell game={game} notes={<Notes />}>
      <EvolutionArena />
    </GameShell>
  );
}

function Notes() {
  return (
    <>
      <p>
        Nobody programs these creatures to find food. Each one is steered by a small neural network whose 106 numbers
        start out random. The game keeps the numbers that happen to work and remixes them.
      </p>
      <h3>The brain</h3>
      <p>
        Every simulation step, a creature reads 10 senses: direction and closeness of the nearest food, the same for the
        nearest predator, closeness of walls ahead and to either side, and its own energy. Those feed 8 hidden nodes and
        then 2 outputs, turn and thrust. Creatures do not learn during their lives. All improvement happens between
        generations.
      </p>
      <h3>The genetic algorithm</h3>
      <ul>
        <li>
          <strong>Fitness</strong> is 10 points per food eaten plus 1 per second survived, up to 20 seconds.
        </li>
        <li>
          <strong>Selection</strong> draws four creatures at random and picks the fittest as a parent. Two parents are
          chosen this way for each child.
        </li>
        <li>
          <strong>Crossover</strong> takes each weight from either parent with equal chance.
        </li>
        <li>
          <strong>Mutation</strong> adds a small random nudge to each weight with the probability you set.
        </li>
        <li>
          <strong>Elitism</strong> copies the two fittest creatures into the next generation unchanged.
        </li>
      </ul>
      <h3>The seed</h3>
      <p>
        All randomness comes from the seed. The same seed with the same settings replays the same run. Dropping food or
        moving a slider partway through changes what follows, so a run you interfered with will not repeat unless you
        interfere in the same way at the same moment.
      </p>
      <h3>Limitations</h3>
      <ul>
        <li>
          Creatures are told where the nearest food is. They evolve what to do with that information, not how to see.
        </li>
        <li>
          Fitness is noisy. A creature can do well because food appeared next to it, so the curves wobble and a good
          generation can be followed by a worse one.
        </li>
        <li>The network&apos;s shape is fixed. Only its weights evolve.</li>
        <li>
          At 64x a slow device may not keep up. The game then runs slower than labelled, but computes the same results.
        </li>
      </ul>
    </>
  );
}
