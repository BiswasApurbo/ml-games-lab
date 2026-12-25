"use client";

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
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
} from "@/lib/hooks";
import { useAchievements, useRunEnd } from "@/lib/profile";
import { remove, save, useBestScore, useStored } from "@/lib/storage";
import { ACHIEVEMENTS } from "./achievements";
import { MAX_SAVED_MAZES, missionById, parseSavedMazes, parseTraining, type SavedMaze } from "./save";
import { dailyMission, decodeMaze, decodeSetup, encodeMaze, encodeSetup } from "./share";
import { RescueEngine, SPEEDS, thriftPoints, WINDOW, type Snapshot } from "./engine";
import { HEIGHT, MAX_REWARDS, MISSIONS, nextMission, WIDTH, type Cell, type Mission } from "./maze";
import { CELL, drawMaze } from "./render";

const TOOLS: { value: Cell; label: string }[] = [
  { value: "wall", label: "Wall" },
  { value: "empty", label: "Erase" },
  { value: "start", label: "Start" },
  { value: "goal", label: "Survivor" },
  { value: "trap", label: "Trap" },
  { value: "reward", label: "Supplies" },
];
const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const OUTCOMES = { goal: "reached survivor", trap: "hit a trap", timeout: "ran out of steps" };

const GAME = "rl";
const RUN = "rl:training";
const MAZES = "rl:mazes";
const SHORTCUTS: [string, string][] = [
  ["P", "Pause or resume"],
  ["L", "Launch rescue"],
  ["1 – 4", "Change speed"],
  ["V", "Show learned values"],
];

const shareLink = (engine: RescueEngine, snap: Snapshot) =>
  window.location.origin + window.location.pathname + encodeSetup({ maze: engine.maze, settings: snap.settings });

export function RescueGame() {
  const [engine] = useState(() => new RescueEngine());
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  useAchievements(GAME, ACHIEVEMENTS, snap);
  return (
    <>
      {snap.phase === "title" ? <Title engine={engine} /> : <Game engine={engine} snap={snap} />}
      <Progress game={GAME} achievements={ACHIEVEMENTS} shortcuts={SHORTCUTS} />
    </>
  );
}

/** Starts training at once, so the first thing a player sees is the robot moving. */
function begin(engine: RescueEngine, mission: Mission) {
  engine.startMission(mission);
  engine.setRunning(true);
}

function restart(engine: RescueEngine) {
  engine.reset();
  engine.setRunning(true);
}

function Title({ engine }: { engine: RescueEngine }) {
  const isClient = useIsClient();
  const query = useQuery();
  const shared = useMemo(() => decodeSetup(query), [query]);
  const saved = useStored(RUN, parseTraining);
  const mazes = useStored(MAZES, parseSavedMazes) ?? [];
  const bests = [useBestScore("rl:easy")[0], useBestScore("rl:medium")[0]];
  const next = bests[0] === 0 ? MISSIONS[0] : bests[1] === 0 ? MISSIONS[1] : MISSIONS[2];
  return (
    <TitleScreen
      game={GAMES.rl}
      play={{ label: `Play ${next.title}`, onClick: () => begin(engine, next) }}
      extra={
        <>
          {saved && (
            <Button onClick={() => engine.restore(saved)}>
              Continue {missionById(saved.mission)?.title ?? "your maze"}, episode {saved.episode}
            </Button>
          )}
          {shared && <Button onClick={() => engine.open(shared)}>Open the shared maze</Button>}
        </>
      }
      steps={[
        "The robot starts out moving at random and learns from what each move earns: +10 for the survivor, -10 for a trap.",
        "Tune how it learns while it trains. Colours show how good each cell looks to it, and arrows show the move it prefers.",
        "Launch the rescue: one run, no more learning. Unused training episodes and collected supplies raise your score.",
      ]}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {MISSIONS.map((m) => (
          <MissionCard key={m.id} mission={m} onStart={() => begin(engine, m)} />
        ))}
        <StartCard
          title="Maze editor"
          detail="Build your own maze and train on it for as long as you like."
          onClick={() => engine.edit()}
        />
        {isClient && (
          <StartCard
            title="Daily maze"
            detail="A new maze every day, the same for everyone. 150 training episodes."
            onClick={() => begin(engine, dailyMission())}
          />
        )}
      </div>
      {mazes.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold">Your saved mazes</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {mazes.map((m, i) => (
              <li key={m.name} className="flex items-center gap-2 py-1.5">
                <span className="flex-1">{m.name}</span>
                <Button aria-label={`Open ${m.name}`} onClick={() => engine.useMaze(decodeMaze(m.maze)!)}>
                  Open
                </Button>
                <Button
                  variant="quiet"
                  aria-label={`Delete ${m.name}`}
                  onClick={() =>
                    save(
                      MAZES,
                      mazes.filter((_, j) => j !== i),
                    )
                  }
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </TitleScreen>
  );
}

function MissionCard({ mission, onStart }: { mission: Mission; onStart: () => void }) {
  const [best] = useBestScore(`rl:${mission.id}`);
  return (
    <StartCard
      title={mission.title}
      detail={`${mission.brief}. ${mission.episodes} training episodes.`}
      best={best}
      onClick={onStart}
    />
  );
}

function Game({ engine, snap }: { engine: RescueEngine; snap: Snapshot }) {
  const { phase, mission, settings } = snap;
  const editing = phase === "edit";
  const [, submitBest] = useBestScore(`rl:${mission?.id ?? "custom"}`);
  const score = snap.result?.score ?? 0;
  useEffect(() => {
    if (score > 0 && mission) submitBest(score);
  }, [score, mission, submitBest]);
  const { result } = snap;
  const won = result?.outcome === "goal";
  useRunEnd(
    GAME,
    result && {
      run: snap.run,
      title: `${mission?.title ?? "Custom maze"}, ${won ? "rescued" : result.outcome === "trap" ? "hit a trap" : "got lost"}`,
      score: mission && won ? score : null,
      won,
    },
  );
  useEffect(() => {
    if (phase === "rescue") remove(RUN);
  }, [phase]);
  const persist = () => {
    const training = engine.save();
    if (training) save(RUN, training);
  };
  useAutosave(persist, phase === "train");
  useShortcuts({
    p: (phase === "train" || phase === "rescue") && (() => engine.setRunning(!snap.running)),
    l: phase === "train" && snap.episode > 0 && (() => engine.startRescue()),
    v: () => engine.setHeatmap(!snap.heatmap),
    ...Object.fromEntries(SPEEDS.map((s, i) => [i + 1, !editing && (() => engine.setSpeed(s.value))])),
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        <StatRow>
          <Stat label="Episode" value={mission ? `${snap.episode} / ${mission.episodes}` : snap.episode} />
          <Stat
            label="Success rate"
            value={snap.episode ? `${Math.round(snap.successRate * 100)}%` : "–"}
            note={`last ${Math.min(WINDOW, snap.episode) || WINDOW} episodes`}
          />
          <Stat
            label="Exploring (epsilon)"
            value={`${(snap.epsilon * 100).toFixed(1)}%`}
            note="chance of a random move"
          />
          <Stat
            label="Last episode"
            value={<span className="text-sm">{snap.lastOutcome ? OUTCOMES[snap.lastOutcome] : "–"}</span>}
          />
        </StatRow>

        {editing && <Choice label="Paint with" value={snap.tool} options={TOOLS} onChange={(t) => engine.setTool(t)} />}
        {!editing && (
          <Coach
            game={GAME}
            id="train"
            steps={[
              {
                text: "The robot knows nothing yet, so it wanders at random. Choose Fast under Training speed.",
                done: snap.speed >= 600 || snap.episode >= 15,
              },
              {
                text: "Arrows show the move it now prefers in each cell. Wait until the success rate passes 80%.",
                done: snap.episode >= 10 && snap.successRate > 0.8,
              },
              {
                text: "It looks ready. Launch the rescue: every unused training episode is worth points.",
                done: phase === "rescue" || phase === "result",
              },
            ]}
          />
        )}
        <LiveText
          text={
            snap.episode > 0
              ? `Episode ${snap.episode}. Success rate ${Math.round(snap.successRate * 100)}%.${snap.running ? "" : " Stopped."}`
              : ""
          }
        />
        <Board engine={engine} snap={snap} />

        {editing && (
          <p
            role="status"
            className={`rounded-md border px-3 py-2 text-sm ${snap.problem ? "border-bad" : "border-line text-muted"}`}
          >
            {snap.problem ?? (snap.notice || `Ready to train. The shortest safe route is ${snap.shortest} moves.`)}
          </p>
        )}
        {phase === "result" && <Result engine={engine} snap={snap} />}
        <Actions engine={engine} snap={snap} onLeave={persist} />

        <Panel title="Return by episode">
          <ReturnChart returns={snap.returns} averages={snap.averages} firstEpisode={snap.firstEpisode} />
        </Panel>
      </div>

      <Panel title="How the robot learns" className="self-start">
        <div className="space-y-4">
          <Choice
            label="Training speed"
            value={snap.speed}
            options={SPEEDS}
            onChange={(speed) => engine.setSpeed(speed)}
          />
          <Slider
            label="Learning rate (alpha)"
            value={settings.alpha}
            min={0.01}
            max={1}
            step={0.01}
            format={(v) => v.toFixed(2)}
            hint="How far each new experience moves an old estimate."
            onChange={(alpha) => engine.configure({ alpha })}
          />
          <Slider
            label="Discount factor (gamma)"
            value={settings.gamma}
            min={0.5}
            max={0.99}
            step={0.01}
            format={(v) => v.toFixed(2)}
            hint="How much a reward later counts compared with one now."
            onChange={(gamma) => engine.configure({ gamma })}
          />
          <Slider
            label="Epsilon decay"
            value={settings.epsilonDecay}
            min={0.9}
            max={0.999}
            step={0.001}
            format={(v) => v.toFixed(3)}
            hint="Epsilon is multiplied by this after each episode. Lower stops exploring sooner."
            onChange={(epsilonDecay) => engine.configure({ epsilonDecay })}
          />
          <Toggle label="Show learned values" checked={snap.heatmap} onChange={(on) => engine.setHeatmap(on)} />
          <p className="text-xs leading-snug text-muted">
            Blue cells look promising and striped orange cells look bad. Stronger colour means a larger value. Arrows
            show the preferred move. Values change once supplies are collected, because the robot then has new goals.
          </p>
        </div>
      </Panel>
    </div>
  );
}

/** Redraws only when an episode ends, not with every update of the numbers. */
const ReturnChart = memo(function ReturnChart(props: {
  returns: readonly number[];
  averages: readonly number[];
  firstEpisode: number;
}) {
  return (
    <LineChart
      xLabel="Episode"
      firstX={props.firstEpisode}
      series={[
        { label: "Return", color: "#d97a2b", values: props.returns },
        { label: `Average of last ${WINDOW}`, color: "#3987e5", values: props.averages },
      ]}
      empty="Each finished episode adds a point: the total reward the robot earned."
    />
  );
});

function Board({ engine, snap }: { engine: RescueEngine; snap: Snapshot }) {
  const board = useSurface(WIDTH * CELL, HEIGHT * CELL);
  const [cursor, setCursor] = useState<number | null>(null);
  const painting = useRef(false);
  const editing = snap.phase === "edit";

  const away = useAutoPause(snap.running, () => engine.setRunning(false));
  const paused = !snap.running && ((snap.phase === "train" && snap.episodesLeft !== 0) || snap.phase === "rescue");
  useAnimation({
    active: snap.running,
    surfaces: [board],
    advance: (dt) => engine.frame(dt),
    draw: () => {
      const ctx = board.begin();
      if (ctx) drawMaze(ctx, engine, { heatmap: snap.heatmap, editing, cursor });
    },
  });

  const cellAt = (e: PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPosition(e, WIDTH, HEIGHT);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? null : y * WIDTH + x;
  };
  const paintAt = (e: PointerEvent<HTMLCanvasElement>) => {
    const cell = cellAt(e);
    if (cell !== null) engine.paint(cell);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!editing) return;
    const at = cursor ?? Math.floor(HEIGHT / 2) * WIDTH + Math.floor(WIDTH / 2);
    const arrow = ARROWS[e.key];
    const tool = TOOLS[Number(e.key) - 1];
    if (arrow) {
      const x = Math.max(0, Math.min(WIDTH - 1, (at % WIDTH) + arrow[0]));
      const y = Math.max(0, Math.min(HEIGHT - 1, Math.floor(at / WIDTH) + arrow[1]));
      setCursor(y * WIDTH + x);
    } else if (e.key === " " || e.key === "Enter") {
      setCursor(at);
      engine.paint(at);
    } else if (tool) {
      engine.setTool(tool.value);
    } else {
      return;
    }
    e.preventDefault();
  };

  return (
    <div className="relative">
      <Canvas
        surface={board}
        tabIndex={editing ? 0 : -1}
        role={editing ? "application" : "img"}
        aria-label={
          editing
            ? "Maze editor. Arrow keys move the cursor, Space paints, and keys 1 to 6 choose what to paint."
            : "The maze, with the robot training in it."
        }
        style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        className={`block w-full rounded-lg border border-line bg-panel ${editing ? "cursor-pointer touch-none" : ""}`}
        onPointerDown={(e) => {
          if (!editing || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          painting.current = true;
          setCursor(null);
          paintAt(e);
        }}
        onPointerMove={(e) => {
          if (painting.current) paintAt(e);
        }}
        onPointerUp={() => (painting.current = false)}
        onPointerCancel={() => (painting.current = false)}
        onKeyDown={onKeyDown}
        onBlur={() => setCursor(null)}
      />
      {paused && <Badge>{away ? "Paused while you were away" : "Paused"}</Badge>}
    </div>
  );
}

/** The first unused name of the form "Maze 1". */
function mazeName(mazes: SavedMaze[]): string {
  let n = 1;
  while (mazes.some((m) => m.name === `Maze ${n}`)) n++;
  return `Maze ${n}`;
}

function Actions({ engine, snap, onLeave }: { engine: RescueEngine; snap: Snapshot; onLeave: () => void }) {
  const mazes = useStored(MAZES, parseSavedMazes) ?? [];
  const code = encodeMaze(engine.maze);
  const stored = mazes.some((m) => m.maze === code);
  const { phase, running, mission } = snap;
  const spent = snap.episodesLeft === 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {phase === "edit" && (
          <Button
            variant="primary"
            disabled={snap.problem !== null}
            onClick={() => {
              engine.finishEditing();
              engine.setRunning(true);
            }}
          >
            Train on this maze
          </Button>
        )}
        {phase === "train" && !spent && (
          <Button variant="primary" onClick={() => engine.setRunning(!running)}>
            {running ? "Pause" : "Resume training"}
          </Button>
        )}
        {phase === "train" && (
          <Button
            variant={spent ? "primary" : "default"}
            disabled={snap.episode === 0}
            onClick={() => engine.startRescue()}
          >
            Launch rescue
          </Button>
        )}
        {phase === "rescue" && (
          <Button variant="primary" onClick={() => engine.setRunning(!running)}>
            {running ? "Pause" : "Resume"}
          </Button>
        )}
        {phase !== "edit" && phase !== "result" && <Button onClick={() => restart(engine)}>Reset learning</Button>}
        {phase !== "edit" && <Button onClick={() => engine.edit(true)}>Edit maze</Button>}
        {phase === "edit" && (
          <>
            <Button onClick={() => engine.randomize()}>Random maze</Button>
            <Button onClick={() => engine.edit()}>Clear maze</Button>
            <Button
              disabled={stored || mazes.length >= MAX_SAVED_MAZES || snap.problem !== null}
              onClick={() => save(MAZES, [...mazes, { name: mazeName(mazes), maze: code }])}
            >
              {stored ? "Maze saved" : mazes.length >= MAX_SAVED_MAZES ? "Saved mazes full" : "Save maze"}
            </Button>
          </>
        )}
        {(phase === "edit" || mission === null) && snap.problem === null && (
          <CopyButton label="Copy maze link" text={() => shareLink(engine, snap)} />
        )}
        <Button
          variant="quiet"
          className="ml-auto"
          onClick={() => {
            onLeave();
            engine.toTitle();
          }}
        >
          Change mission
        </Button>
      </div>
      {phase !== "result" && (
        <p className="text-sm text-muted">
          {phase === "edit"
            ? `Editing erases what the robot learned. A maze holds up to ${MAX_REWARDS} supplies.`
            : phase === "rescue"
              ? "Rescue in progress: always the preferred move, no exploring, no learning."
              : spent
                ? "Training is used up. Launch the rescue and see what it learned."
                : mission
                  ? "You get one rescue run. Launch early for more points, but only if you trust the arrows."
                  : "Launch a rescue whenever you want to test what it has learned."}
        </p>
      )}
    </>
  );
}

function Result({ engine, snap }: { engine: RescueEngine; snap: Snapshot }) {
  const { result, mission } = snap;
  if (!result) return null;
  const won = result.outcome === "goal";
  const next = mission && nextMission(mission.id);
  const title = won
    ? mission
      ? `Rescued: ${result.score} points`
      : "Rescued"
    : result.outcome === "trap"
      ? "The robot walked into a trap"
      : "The robot got lost";
  return (
    <ResultCard
      title={title}
      actions={
        <>
          {won && next && (
            <Button variant="primary" onClick={() => begin(engine, next)}>
              Next mission
            </Button>
          )}
          <Button variant={won && next ? "default" : "primary"} onClick={() => restart(engine)}>
            Train again from scratch
          </Button>
          <CopyButton
            label="Copy result"
            text={() =>
              `RL Rescue, ${mission?.title ?? "custom maze"}: ${title}. ${snap.episode} training episodes, ${result.steps} moves (shortest route ${snap.shortest}). ${shareLink(engine, snap)}`
            }
          />
        </>
      }
    >
      {won ? (
        <p>
          It took {result.steps} moves. The shortest safe route is {snap.shortest}. It collected {result.collected} of{" "}
          {result.rewards} supplies after {snap.episode} training episodes.
          {mission &&
            ` Points: 500 for the rescue, ${thriftPoints(mission.episodes, snap.episode)} for unused training, ${150 * result.collected} for supplies.`}
        </p>
      ) : (
        <p>
          {result.outcome === "trap"
            ? "Its best guess led somewhere deadly. "
            : result.stuck
              ? `It began repeating itself after ${result.steps} ${result.steps === 1 ? "move" : "moves"} and would never have reached the survivor. `
              : `It used all ${result.steps} moves without reaching the survivor. `}
          After {snap.episode} episodes the learned values did not yet lead all the way there. Train longer, or raise
          the learning rate.
        </p>
      )}
    </ResultCard>
  );
}
