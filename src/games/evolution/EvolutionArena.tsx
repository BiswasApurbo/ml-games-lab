"use client";

import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { Canvas } from "@/components/Canvas";
import { StartCard, TitleScreen } from "@/components/GameShell";
import { LineChart } from "@/components/LineChart";
import { Badge, Coach, CopyButton, LiveText, Progress } from "@/components/Play";
import { Button, Choice, Panel, ResultCard, Slider, Stat, StatRow, Toggle } from "@/components/ui";
import { GAMES } from "@/lib/games";
import {
  pointerPosition,
  useAnimation,
  useAutoPause,
  useAutosave,
  useIsClient,
  useQuery,
  useShortcuts,
  useSurface,
  type Surface,
} from "@/lib/hooks";
import { useAchievements, useRunEnd } from "@/lib/profile";
import { playSound } from "@/lib/sound";
import { remove, save, useBestScore, useStored } from "@/lib/storage";
import { ACHIEVEMENTS } from "./achievements";
import { dailyChallenge, decodeChallenge, encodeChallenge } from "./share";
import { randomSeed } from "@/lib/rng";
import {
  DROPS_PER_GENERATION,
  DUEL_SECONDS,
  EvolutionEngine,
  GENERATION_SECONDS,
  missionById,
  MISSIONS,
  nextMission,
  parseSavedRun,
  SPEEDS,
  type Mission,
  type Snapshot,
} from "./engine";
import { BRAIN_HEIGHT, BRAIN_WIDTH, drawBrain, drawWorld } from "./render";
import { HEIGHT, WIDTH } from "./world";

const percent = (v: number) => `${Math.round(v * 100)}%`;
const secs = (v: number) => `${v.toFixed(1)}s`;

const DIRECTIONS: Record<string, [number, number]> = {
  arrowup: [0, -1],
  arrowdown: [0, 1],
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

const GAME = "evolution";
const RUN = "evolution:run";

/** What this run is called in results and on the clipboard. */
const runName = (mission: Mission | null) => mission?.title ?? "Sandbox";
const shareLink = (snap: Snapshot) => window.location.origin + window.location.pathname + encodeChallenge(snap);

export function EvolutionArena() {
  const [engine] = useState(() => new EvolutionEngine());
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  useAchievements(GAME, ACHIEVEMENTS, snap);
  return (
    <>
      {snap.phase === "title" ? <Title engine={engine} /> : <Arena engine={engine} snap={snap} />}
      <Progress game={GAME} achievements={ACHIEVEMENTS} shortcuts={SHORTCUTS} />
    </>
  );
}

const SHORTCUTS: [string, string][] = [
  ["P", "Pause or resume"],
  ["G", "Finish generation"],
  ["1 – 4", "Change speed"],
  ["C", "Challenge champion"],
];

function Title({ engine }: { engine: EvolutionEngine }) {
  const isClient = useIsClient();
  const shared = decodeChallenge(useQuery());
  const saved = useStored(RUN, parseSavedRun);
  const bests = [useBestScore("evolution:foragers")[0], useBestScore("evolution:hunted")[0]];
  const next = bests[0] === 0 ? MISSIONS[0] : bests[1] === 0 ? MISSIONS[1] : MISSIONS[2];
  const savedMission = saved && missionById(saved.mission, saved.seed);
  return (
    <TitleScreen
      game={GAMES.evolution}
      play={{ label: `Play ${next.title}`, onClick: () => engine.start(next) }}
      extra={
        <>
          {saved && (
            <Button onClick={() => engine.restore(saved)}>
              Continue {runName(savedMission)}, generation {saved.generation}
            </Button>
          )}
          {shared && (
            <Button onClick={() => engine.start(shared.mission, shared.seed, shared.settings)}>
              Play shared {runName(shared.mission)}, seed {shared.seed}
            </Button>
          )}
        </>
      }
      steps={[
        "Watch a generation. Each creature gets 10 points per food eaten plus 1 per second survived. The fittest become parents.",
        "Tune mutation rate and population, and drop food where it helps. Reach the target average before generations run out.",
        "Challenge your champion to a duel. Steer with arrow keys, WASD, or by holding a finger or mouse button on the arena.",
      ]}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {MISSIONS.map((m) => (
          <MissionCard key={m.id} mission={m} onStart={() => engine.start(m)} />
        ))}
        <StartCard title="Sandbox" detail="No goal. Every setting is yours." onClick={() => engine.start(null)} />
        {isClient && (
          <StartCard
            title="Daily challenge"
            detail="Hunted with a seed that changes every day, the same for everyone."
            onClick={() => {
              const { mission, seed, settings } = dailyChallenge();
              engine.start(mission, seed, settings);
            }}
          />
        )}
      </div>
    </TitleScreen>
  );
}

function MissionCard({ mission, onStart }: { mission: Mission; onStart: () => void }) {
  const [best] = useBestScore(`evolution:${mission.id}`);
  return (
    <StartCard
      title={mission.title}
      detail={`${mission.brief}. Reach average fitness ${mission.target} within ${mission.limit} generations.`}
      best={best}
      onClick={onStart}
    />
  );
}

/** How the last generation compared with the one before it. */
function trend({ average }: Snapshot): string {
  const last = average.at(-1);
  const before = average.at(-2);
  if (last === undefined) return "";
  if (before === undefined) return `Generation 1 averaged ${last.toFixed(1)}. `;
  const change = last - before;
  return `Generation ${average.length} averaged ${last.toFixed(1)}, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}. `;
}

function liveSummary(snap: Snapshot): string {
  const { duel } = snap;
  if (!duel) return snap.paused ? "Paused" : trend(snap);
  return duel.waiting ? "Duel ready. Steer to begin." : `You ate ${duel.player.food}. Champion ate ${duel.rival.food}.`;
}

function Arena({ engine, snap }: { engine: EvolutionEngine; snap: Snapshot }) {
  const arena = useSurface(WIDTH, HEIGHT);
  const brain = useSurface(BRAIN_WIDTH, BRAIN_HEIGHT);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const keys = useRef(new Set<string>());
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [, submitBest] = useBestScore(`evolution:${snap.mission?.id ?? "sandbox"}`);
  const inDuel = snap.duel !== null;
  const dueling = snap.phase === "duel";
  const over = snap.phase === "won" || snap.phase === "lost" || snap.phase === "duelOver";

  useEffect(() => {
    if (snap.phase === "won") submitBest(snap.score);
    if (snap.phase === "won" || snap.phase === "lost") remove(RUN);
  }, [snap.phase, snap.score, submitBest]);
  const won = snap.phase === "won";
  useRunEnd(
    GAME,
    won || snap.phase === "lost"
      ? {
          run: snap.run,
          title: `${runName(snap.mission)}, ${won ? "won" : "not solved"}`,
          score: won ? snap.score : null,
          won,
        }
      : null,
  );

  const persist = () => {
    const run = engine.save();
    if (run) save(RUN, run);
  };
  useAutosave(persist, snap.phase === "evolve");

  const eaten = snap.duel?.player.food ?? 0;
  useEffect(() => {
    if (eaten > 0) playSound("eat");
  }, [eaten]);

  useShortcuts({
    p: !over && (() => engine.setPaused(!snap.paused)),
    g: snap.phase === "evolve" && (() => engine.skipGeneration()),
    c: !dueling && snap.champion !== null && (() => engine.startDuel()),
    ...Object.fromEntries(SPEEDS.map((speed, i) => [i + 1, !inDuel && (() => engine.setSpeed(speed))])),
  });

  // Duel keys are held, so listen on the window for release outside the canvas.
  useEffect(() => {
    if (!dueling) return;
    const held = keys.current;
    const down = (e: globalThis.KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(key in DIRECTIONS) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      held.add(key);
    };
    const up = (e: globalThis.KeyboardEvent) => held.delete(e.key.toLowerCase());
    const clear = () => held.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      held.clear();
      pointer.current = null;
    };
  }, [dueling]);

  const steer = () => {
    let dx = 0;
    let dy = 0;
    for (const key of keys.current) {
      dx += DIRECTIONS[key][0];
      dy += DIRECTIONS[key][1];
    }
    const me = engine.world.creatures[0];
    if (dx === 0 && dy === 0 && pointer.current) {
      dx = pointer.current.x - me.x;
      dy = pointer.current.y - me.y;
    }
    engine.setPilot(dx === 0 && dy === 0 ? null : Math.atan2(dy, dx));
  };

  const away = useAutoPause(snap.active, () => engine.setPaused(true));
  useAnimation({
    active: snap.active,
    surfaces: [arena, brain],
    advance: (dt) => {
      if (dueling) steer();
      engine.frame(dt);
    },
    draw: ({ effects }) => {
      const { world, focus, blend } = engine;
      const ctx = arena.begin();
      if (ctx) drawWorld(ctx, world, { focus, duel: inDuel, cursor: inDuel ? null : cursor, blend, effects });
      const shown = inDuel ? world.creatures[1] : focus;
      const net = shown && brain.begin();
      if (net) drawBrain(net, shown);
    },
  });

  const act = (x: number, y: number) => {
    if (!engine.watchAt(x, y)) engine.drop(x, y);
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dueling) return;
    const p = pointerPosition(e, WIDTH, HEIGHT);
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = p;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (inDuel) return;
    const direction = DIRECTIONS[e.key.toLowerCase()];
    const at = cursor ?? { x: WIDTH / 2, y: HEIGHT / 2 };
    if (direction && e.key.startsWith("Arrow")) {
      e.preventDefault();
      setCursor({
        x: Math.max(10, Math.min(WIDTH - 10, at.x + direction[0] * 20)),
        y: Math.max(10, Math.min(HEIGHT - 10, at.y + direction[1] * 20)),
      });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      act(at.x, at.y);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        {snap.duel ? (
          <StatRow>
            <Stat label="Your food" value={snap.duel.player.food} note={snap.duel.player.status} />
            <Stat label="Champion's food" value={snap.duel.rival.food} note={snap.duel.rival.status} />
            <Stat label="Time left" value={secs(snap.duel.left)} />
            <Stat label="Duels won" value={snap.duelWins} />
          </StatRow>
        ) : (
          <StatRow>
            <Stat
              label="Generation"
              value={snap.mission ? `${snap.generation} / ${snap.mission.limit}` : snap.generation}
            />
            <Stat label="Average so far" value={snap.liveAverage.toFixed(1)} />
            <Stat label="Alive" value={`${snap.alive} / ${snap.population}`} />
            <Stat label="Time" value={`${snap.time.toFixed(0)} / ${GENERATION_SECONDS}s`} />
          </StatRow>
        )}

        <Coach
          game={GAME}
          id="evolve"
          steps={[
            {
              text: "These creatures steer with random brains. Click or tap an empty spot in the arena to drop food for them.",
              done: snap.dropsUsed > 0 || snap.generation > 1,
            },
            {
              text: "The best eaters become parents of the next generation. Choose 16x under Simulation speed to see it happen.",
              done: snap.speed >= 16 || snap.generation > 3,
            },
            {
              text: snap.mission
                ? `Watch the blue average line climb. Reach ${snap.mission.target} to win. If it stalls, try another mutation rate.`
                : "Watch the blue average line climb, then try another mutation rate.",
              done: snap.generation > 4 || over,
            },
            { text: "Think you can do better? Press Duel the champion and steer one yourself.", done: inDuel },
          ]}
        />
        <LiveText text={liveSummary(snap)} />

        <div className="relative">
          <Canvas
            surface={arena}
            tabIndex={0}
            role="application"
            aria-label={
              inDuel
                ? "Duel arena. Steer the white creature with the arrow keys."
                : "Evolution arena. Arrow keys move the cursor. Enter drops food, or watches the creature under the cursor."
            }
            className={`block aspect-[900/560] w-full rounded-lg border border-line bg-panel ${
              // Swiping scrolls the page, except in a duel, where it steers.
              dueling ? "touch-none" : "cursor-crosshair touch-manipulation"
            }`}
            onClick={(e) => {
              const p = pointerPosition(e, WIDTH, HEIGHT);
              if (!inDuel) act(p.x, p.y);
            }}
            onPointerDown={onPointerDown}
            onPointerMove={(e) => {
              if (pointer.current) pointer.current = pointerPosition(e, WIDTH, HEIGHT);
            }}
            onPointerUp={() => (pointer.current = null)}
            onPointerCancel={() => (pointer.current = null)}
            onKeyDown={onKeyDown}
            onBlur={() => setCursor(null)}
          />
          {snap.paused && !over && <Badge>{away ? "Paused while you were away" : "Paused"}</Badge>}
          {snap.skipping && <Badge>Computing generation {snap.generation}</Badge>}
          {snap.duel?.waiting && !snap.paused && <Badge>Steer to begin</Badge>}
        </div>

        {over && <Results engine={engine} snap={snap} />}

        <div className="flex flex-wrap items-center gap-2">
          {!over && (
            <Button variant="primary" onClick={() => engine.setPaused(!snap.paused)}>
              {snap.paused ? "Resume" : "Pause"}
            </Button>
          )}
          {inDuel ? (
            !over && <Button onClick={() => engine.endDuel()}>Leave duel</Button>
          ) : (
            <>
              {!over && (
                <>
                  <Button disabled={snap.skipping} onClick={() => engine.skipGeneration()}>
                    Step one generation
                  </Button>
                  <Button disabled={!snap.champion} onClick={() => engine.startDuel()}>
                    Duel the champion
                  </Button>
                </>
              )}
              <Button onClick={() => engine.reset()}>Reset</Button>
            </>
          )}
          <Button
            variant="quiet"
            className="ml-auto"
            onClick={() => {
              persist();
              engine.toTitle();
            }}
          >
            Change mission
          </Button>
        </div>
        {!over && (
          <p className="text-sm text-muted">
            {inDuel
              ? `Eat more than the champion in ${DUEL_SECONDS} seconds. The ring around each creature is its energy.`
              : `${trend(snap)}Click or tap the arena to drop food (${snap.drops} of ${DROPS_PER_GENERATION} left this generation), or a creature to watch it.`}
          </p>
        )}

        <Panel title="Fitness by generation">
          <FitnessChart best={snap.best} average={snap.average} target={snap.mission?.target} />
        </Panel>
      </div>

      <div className="space-y-4">
        {!inDuel && (
          <Panel title="Controls">
            <div className="space-y-4">
              <Choice
                label="Simulation speed"
                value={snap.speed}
                options={SPEEDS.map((s) => ({ value: s, label: `${s}x` }))}
                onChange={(s) => engine.setSpeed(s)}
              />
              <Slider
                label="Mutation rate"
                value={snap.settings.mutation}
                min={0}
                max={1}
                step={0.01}
                format={percent}
                hint="Chance that each inherited weight is nudged."
                onChange={(mutation) => engine.configure({ mutation })}
              />
              <Slider
                label="Population"
                value={snap.settings.population}
                min={10}
                max={120}
                step={5}
                hint="Applies from the next generation."
                onChange={(population) => engine.configure({ population })}
              />
              <Slider
                label="Food"
                value={snap.settings.food}
                min={5}
                max={100}
                step={5}
                disabled={snap.mission !== null}
                hint={snap.mission ? "Fixed by this mission." : "Pieces in the arena at any time."}
                onChange={(food) => engine.configure({ food })}
              />
              <Toggle
                label={snap.mission ? "Predators (fixed by this mission)" : "Predators"}
                checked={snap.settings.predators}
                disabled={snap.mission !== null}
                onChange={(predators) => engine.configure({ predators })}
              />
              <SeedForm key={snap.seed} seed={snap.seed} onApply={(seed) => engine.reset(seed)} />
              <CopyButton label="Copy link to this setup" text={() => shareLink(snap)} />
            </div>
          </Panel>
        )}
        <Inspector engine={engine} snap={snap} brain={brain} />
      </div>
    </div>
  );
}

/** Redraws only when a generation ends, not with every update of the numbers. */
const FitnessChart = memo(function FitnessChart(props: {
  best: readonly number[];
  average: readonly number[];
  target?: number;
}) {
  return (
    <LineChart
      xLabel="Generation"
      series={[
        { label: "Best", color: "#d97a2b", values: props.best },
        { label: "Average", color: "#3987e5", values: props.average },
      ]}
      goal={props.target ? { value: props.target, label: `Target average ${props.target}` } : undefined}
      empty="The first point appears when generation 1 ends."
    />
  );
});

function SeedForm({ seed, onApply }: { seed: string; onApply: (seed: string) => void }) {
  const [draft, setDraft] = useState(seed);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onApply(draft);
      }}
    >
      <label htmlFor="seed" className="text-sm">
        Seed
      </label>
      <div className="mt-1 flex gap-1.5">
        <input
          id="seed"
          value={draft}
          maxLength={24}
          autoComplete="off"
          onChange={(e) => setDraft(e.target.value)}
          className="min-h-11 w-full min-w-0 rounded-md border border-edge bg-bg px-3 font-mono text-sm"
        />
        <Button type="submit">Apply</Button>
        <Button onClick={() => onApply(randomSeed())}>New</Button>
      </div>
      <p className="mt-1 text-xs text-muted">Both restart from generation 1.</p>
    </form>
  );
}

function Inspector({ engine, snap, brain }: { engine: EvolutionEngine; snap: Snapshot; brain: Surface }) {
  const shown = snap.duel ? snap.duel.rival : snap.watched;
  const { champion } = snap;
  return (
    <Panel title={snap.duel ? "Champion's brain" : snap.watchingLeader ? "Current leader" : "Watched creature"}>
      {shown && (
        <dl className="grid grid-cols-3 gap-3">
          <Stat label="Fitness" value={shown.fitness.toFixed(1)} />
          <Stat label="Food" value={shown.food} />
          <Stat label="Energy" value={shown.status === "alive" ? shown.energy.toFixed(1) : shown.status} />
        </dl>
      )}
      <Canvas
        surface={brain}
        role="img"
        aria-label="Live diagram of the creature's neural network"
        className="mt-3 block aspect-[340/210] w-full"
      />
      <p className="text-xs leading-snug text-muted">
        Blue is positive, dashed orange is negative. Thicker lines are larger weights, and filled circles are active
        right now.
      </p>
      {!snap.duel && !snap.watchingLeader && (
        <Button className="mt-3 w-full" onClick={() => engine.watchLeader()}>
          Watch the leader
        </Button>
      )}
      <h3 className="mt-5 border-t border-line pt-4 text-sm font-semibold">Best creature so far</h3>
      {champion ? (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <Stat label="Fitness" value={champion.fitness.toFixed(1)} />
          <Stat label="Born in generation" value={champion.generation} />
          <Stat label="Food eaten" value={champion.food} />
          <Stat label="Survived" value={secs(champion.age)} />
          <Stat label="Weights" value={champion.weights} note={`mean size ${champion.meanWeight.toFixed(2)}`} />
          <Stat label="Largest input weights" value={<span className="text-sm">{champion.strongestInput}</span>} />
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted">Known once generation 1 ends.</p>
      )}
      <p className="mt-4 text-sm text-muted">
        Population diversity <span className="font-mono tabular-nums text-ink">{snap.diversity.toFixed(2)}</span>, the
        average spread of each weight. Near 0 means everyone is a copy.
      </p>
    </Panel>
  );
}

function Results({ engine, snap }: { engine: EvolutionEngine; snap: Snapshot }) {
  const { mission, duel } = snap;
  if (snap.phase === "duelOver" && duel) {
    const margin = duel.player.food - duel.rival.food;
    return (
      <ResultCard
        key="duel"
        title={margin > 0 ? "You beat your champion" : margin < 0 ? "Your champion wins" : "A draw"}
        actions={
          <>
            <Button variant="primary" onClick={() => engine.startDuel()}>
              Duel again
            </Button>
            <Button onClick={() => engine.endDuel()}>Back to evolution</Button>
          </>
        }
      >
        <p>
          You ate {duel.player.food} ({duel.player.status}). The champion ate {duel.rival.food} ({duel.rival.status}).
        </p>
        <p>{margin > 0 ? "Evolve it further and try again." : "You bred it, so take the credit anyway."}</p>
      </ResultCard>
    );
  }
  if (!mission) return null;
  const average = snap.average[snap.average.length - 1];
  const next = nextMission(mission.id);
  const won = snap.phase === "won";
  return (
    <ResultCard
      key={snap.phase}
      title={won ? `Mission complete: ${snap.score} points` : "Out of generations"}
      actions={
        <>
          {won && next && (
            <Button variant="primary" onClick={() => engine.start(next)}>
              Next: {next.title}
            </Button>
          )}
          {!won && (
            <Button variant="primary" onClick={() => engine.reset()}>
              Try again
            </Button>
          )}
          <Button onClick={() => engine.startDuel()}>Duel the champion</Button>
          <Button onClick={() => engine.continueFreely()}>Keep evolving</Button>
          <CopyButton
            label="Copy result"
            text={() =>
              `Evolution Arena, ${mission.title}: ${
                won
                  ? `${snap.score} points, won in generation ${snap.generation} of ${mission.limit}`
                  : `not solved in ${mission.limit} generations`
              }. Average fitness ${average.toFixed(1)}, seed ${snap.seed}. ${shareLink(snap)}`
            }
          />
        </>
      }
    >
      {won ? (
        <p>
          Generation {snap.generation} averaged {average.toFixed(1)}, past the target of {mission.target}. You had{" "}
          {mission.limit - snap.generation} generations to spare: 1000 points for winning and 100 for each spare
          generation.
        </p>
      ) : (
        <p>
          The last generation averaged {average.toFixed(1)} and the target was {mission.target}. Very high mutation
          scrambles good brains, and a tiny population has little to select from.
        </p>
      )}
    </ResultCard>
  );
}
