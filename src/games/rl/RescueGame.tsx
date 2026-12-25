"use client";

import { memo, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { Canvas } from "@/components/Canvas";
import { StartCard, TitleScreen } from "@/components/GameShell";
import { LineChart } from "@/components/LineChart";
import { Button, Choice, Panel, ResultCard, Slider, Stat, StatRow, Toggle } from "@/components/ui";
import { GAMES } from "@/lib/games";
import { pointerPosition, useAnimation, useAutoPause, useBestScore, useSurface } from "@/lib/hooks";
import { RescueEngine, SPEEDS, WINDOW, type Snapshot } from "./engine";
import { HEIGHT, MAX_REWARDS, MISSIONS, WIDTH, type Cell, type Mission } from "./maze";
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

export function RescueGame() {
  const [engine] = useState(() => new RescueEngine());
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  if (snap.phase === "title") return <Title engine={engine} />;
  return <Game engine={engine} snap={snap} />;
}

function Title({ engine }: { engine: RescueEngine }) {
  return (
    <TitleScreen
      game={GAMES.rl}
      steps={[
        "Train the robot. It starts out moving at random and learns from what each move earns: +10 for the survivor, -10 for a trap.",
        "Tune how it learns while it trains. Colours show how good each cell looks to it, and arrows show the move it prefers.",
        "Launch the rescue: one run, no more learning. Unused training episodes and collected supplies raise your score.",
      ]}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {MISSIONS.map((m) => (
          <MissionCard key={m.id} mission={m} onStart={() => engine.startMission(m)} />
        ))}
        <StartCard
          title="Maze editor"
          detail="Build your own maze and train on it for as long as you like."
          onClick={() => engine.edit()}
        />
      </div>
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
    if (score > 0) submitBest(score);
  }, [score, submitBest]);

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
        <Actions engine={engine} snap={snap} />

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
            Blue cells look promising and orange cells look bad. Stronger colour means a larger value. Arrows show the
            preferred move. Values change once supplies are collected, because the robot then has new goals.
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

  useAutoPause(() => engine.setRunning(false));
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
  );
}

function Actions({ engine, snap }: { engine: RescueEngine; snap: Snapshot }) {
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
            {running ? "Pause" : snap.episode > 0 ? "Resume training" : "Train"}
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
        {phase !== "edit" && phase !== "result" && <Button onClick={() => engine.reset()}>Reset learning</Button>}
        {phase !== "edit" && <Button onClick={() => engine.edit(true)}>Edit maze</Button>}
        {phase === "edit" && <Button onClick={() => engine.edit()}>Clear maze</Button>}
        <Button variant="quiet" className="ml-auto" onClick={() => engine.toTitle()}>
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
  const next = mission && MISSIONS[MISSIONS.findIndex((m) => m.id === mission.id) + 1];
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
            <Button variant="primary" onClick={() => engine.startMission(next)}>
              Next mission
            </Button>
          )}
          <Button variant={won && next ? "default" : "primary"} onClick={() => engine.reset()}>
            Train again from scratch
          </Button>
        </>
      }
    >
      {won ? (
        <p>
          It took {result.steps} moves. The shortest safe route is {snap.shortest}. It collected {result.collected} of{" "}
          {result.rewards} supplies after {snap.episode} training episodes.
        </p>
      ) : (
        <p>
          {result.outcome === "trap"
            ? "Its best guess led somewhere deadly. "
            : `It used all ${result.steps} moves without reaching the survivor. `}
          After {snap.episode} episodes the learned values did not yet lead all the way there. Train longer, or raise
          the learning rate.
        </p>
      )}
    </ResultCard>
  );
}
