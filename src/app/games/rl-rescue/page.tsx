import type { Metadata } from "next";
import { GameShell } from "@/components/GameShell";
import { RescueGame } from "@/games/rl/RescueGame";
import { GAMES } from "@/lib/games";

const game = GAMES.rl;

export const metadata: Metadata = { title: game.title, description: game.pitch };

export default function RescuePage() {
  return (
    <GameShell game={game} notes={<Notes />}>
      <RescueGame />
    </GameShell>
  );
}

function Notes() {
  return (
    <>
      <p>
        The robot has no map. It keeps a table with one number for every move in every situation: its estimate of how
        much reward that move leads to in the end. Training is the process of correcting those numbers.
      </p>
      <h3>The update rule</h3>
      <p>After every single move, one number in the table changes:</p>
      <p>
        <code>Q(s, a) = Q(s, a) + alpha * (r + gamma * max Q(s&apos;, ·) - Q(s, a))</code>
      </p>
      <p>
        Here <code>s</code> is where the robot was, <code>a</code> the move it made, <code>r</code> the reward it got,
        and <code>s&apos;</code> where it ended up. The estimate moves toward the reward plus the discounted value of
        the best next move. When an episode ends, there is no next move and that part is zero.
      </p>
      <h3>Rewards</h3>
      <ul>
        <li>Every move costs 0.1, so shorter routes score better.</li>
        <li>Reaching the survivor gives +10 and ends the episode.</li>
        <li>A trap gives -10 and ends the episode.</li>
        <li>Supplies give +3 each, once per episode.</li>
        <li>Bumping into a wall costs a move and leaves the robot where it was.</li>
      </ul>
      <h3>Exploring</h3>
      <p>
        With probability epsilon the robot makes a random move. Otherwise it makes the move it currently rates highest,
        breaking ties at random. Epsilon starts at 100% and shrinks after each episode, but never below 2%. That is why
        the training success rate can stay under 100% even when the robot knows the way: an occasional random move can
        send it into a trap.
      </p>
      <h3>What counts as a situation</h3>
      <p>
        A situation is the robot&apos;s cell plus which supplies it has already collected. Without the second part it
        could not tell whether going back for supplies is still worth anything. The table doubles in size with each
        supply, so a maze can hold four.
      </p>
      <h3>Limitations</h3>
      <ul>
        <li>Nothing carries over between mazes. The table describes one layout only, so any edit erases it.</li>
        <li>
          A table works for a small grid. Problems with too many situations to list need function approximation, such as
          a neural network, which this game does not use.
        </li>
        <li>The maze is deterministic. Moves always do what they say.</li>
        <li>
          The robot may settle for a decent route and never find the best one, especially if it stops exploring early.
        </li>
        <li>
          An unreachable survivor is found with an ordinary breadth-first search before training. The robot is not told
          the route.
        </li>
      </ul>
    </>
  );
}
