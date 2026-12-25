"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Canvas } from "@/components/Canvas";
import { StartCard, TitleScreen } from "@/components/GameShell";
import { Badge, Coach, CopyButton, LiveText, Progress } from "@/components/Play";
import { Button, Choice, Meter, Panel, ResultCard, Stat, StatRow, Toggle } from "@/components/ui";
import { GAMES } from "@/lib/games";
import { pointerPosition, useAnimation, useAutoPause, useShortcuts, useSurface } from "@/lib/hooks";
import { useAchievements, useProfile, useRunEnd } from "@/lib/profile";
import { playSound } from "@/lib/sound";
import { remove, save, useBestScore, useStored } from "@/lib/storage";
import { ACHIEVEMENTS } from "./achievements";
import {
  ClassifierEngine,
  DIGITS_PER_LEVEL,
  DRAW_LEVELS,
  FOOL_CONFIDENCE,
  FOOL_LEVELS,
  LOCK_CONFIDENCE,
  MAX_MISSES,
  parseSavedGame,
  type Snapshot,
  type Tool,
} from "./engine";
import { GRID } from "./preprocess";
import { CANVAS_SIZE, type Point } from "./raster";
import { drawModelInput, drawPaper } from "./render";

const percent = (v: number) => `${Math.round(v * 100)}%`;
/** Measured confidence keeps a decimal, so 89.6% never reads as a passing 90%. */
const measured = (v: number) => `${(v * 100).toFixed(1)}%`;
/** Budget use rounds up, so it never looks like more is left than there is. */
const spent = (v: number) => `${Math.ceil(v * 100 - 1e-6)}%`;

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

const GAME = "classifier";
const RUN = "classifier:run";
const SHORTCUTS: [string, string][] = [
  ["P", "Pause or resume"],
  ["U", "Undo"],
  ["S", "Use a sample"],
  ["W", "Show weak spots"],
];

export function FoolTheClassifier() {
  const [engine] = useState(() => new ClassifierEngine());
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  useAchievements(GAME, ACHIEVEMENTS, snap);
  return (
    <>
      {snap.phase === "title" ? <Title engine={engine} /> : <Studio engine={engine} snap={snap} />}
      <Progress game={GAME} achievements={ACHIEVEMENTS} shortcuts={SHORTCUTS} />
    </>
  );
}

function Title({ engine }: { engine: ClassifierEngine }) {
  const [bestDraw] = useBestScore("classifier:draw");
  const [bestFool] = useBestScore("classifier:fool");
  const [{ coached }] = useProfile(GAME);
  const saved = useStored(RUN, parseSavedGame);
  const draw = () => engine.startDraw(!coached.includes("draw"));
  const fool = () => engine.startFool();
  return (
    <TitleScreen
      game={GAMES.classifier}
      play={bestDraw === 0 ? { label: "Play Draw mode", onClick: draw } : { label: "Play Fool mode", onClick: fool }}
      extra={
        saved && (
          <Button onClick={() => engine.restore(saved)}>
            Continue {saved.mode === "draw" ? "Draw" : "Fool"} mode, level {saved.level + 1}, {saved.score} points
          </Button>
        )
      }
      steps={[
        "In Draw mode, write the digit you are asked for before time runs out. Watch the bars: they are the network's live opinion.",
        "In Fool mode, start from a digit it reads correctly and add or erase a little ink until it sees the target digit instead.",
        "Every change costs budget, so aim where the network is sensitive. Turn on the hint to see where that is.",
      ]}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <StartCard
          title="Draw mode"
          detail={`${DRAW_LEVELS.length} levels of ${DIGITS_PER_LEVEL} digits. ${MAX_MISSES} misses end the run.`}
          best={bestDraw}
          onClick={draw}
        />
        <StartCard
          title="Fool mode"
          detail={`${FOOL_LEVELS.length} attacks with a limited ink budget.`}
          best={bestFool}
          onClick={fool}
        />
      </div>
    </TitleScreen>
  );
}

function Studio({ engine, snap }: { engine: ClassifierEngine; snap: Snapshot }) {
  const { phase } = snap;
  const inDraw = phase === "draw" || phase === "drawResult" || phase === "drawOver";
  const [, submitDraw] = useBestScore("classifier:draw");
  const [, submitFool] = useBestScore("classifier:fool");

  useEffect(() => {
    if (snap.score > 0) (inDraw ? submitDraw : submitFool)(snap.score);
  }, [inDraw, snap.score, submitDraw, submitFool]);

  const over = phase === "drawOver" || phase === "foolOver";
  useRunEnd(
    GAME,
    over
      ? {
          run: snap.run,
          title: inDraw ? `Draw mode, ${snap.drawn} digits` : "Fool mode, every level",
          score: snap.score,
          won: !inDraw || snap.misses < MAX_MISSES,
        }
      : null,
  );
  // Progress is saved whenever a new digit or level begins.
  useEffect(() => {
    const game = engine.save();
    if (game) save(RUN, game);
    else if (over) remove(RUN);
  }, [engine, phase, over, snap.level, snap.run]);
  const passed = phase === "drawResult" || phase === "fooled" ? snap.verdict?.passed : undefined;
  useEffect(() => {
    if (passed !== undefined) playSound(passed ? "eat" : "lose");
  }, [passed]);
  const { digit, confidence } = snap.prediction;

  const level = FOOL_LEVELS[snap.level];
  const rule = DRAW_LEVELS[snap.level];

  let instruction: ReactNode;
  if (inDraw) {
    instruction = (
      <>
        Draw a <Digit>{snap.asked}</Digit> with at least {percent(rule.confidence)} confidence.
      </>
    );
  } else if (phase === "setup") {
    instruction = (
      <>
        Draw a clear <Digit>{level.from}</Digit>. Next you will disguise it as a <Digit>{level.to}</Digit>.
      </>
    );
  } else {
    instruction = (
      <>
        This is a <Digit>{level.from}</Digit>. Make the network see a <Digit>{level.to}</Digit>.
      </>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0 space-y-4">
        <StatRow>
          <Stat label="Score" value={snap.score} />
          <Stat label="Streak" value={snap.streak} note={`best ${snap.bestStreak}`} />
          <Stat label="Level" value={`${snap.level + 1} / ${inDraw ? DRAW_LEVELS.length : FOOL_LEVELS.length}`} />
          {inDraw ? (
            <Stat label="Misses" value={`${snap.misses} / ${MAX_MISSES}`} />
          ) : (
            <Stat label="Budget" value={percent(level.budget)} note="of the original ink" />
          )}
        </StatRow>
        <p className="text-xl font-semibold">{instruction}</p>
        <div className="mx-auto max-w-[34rem] space-y-4">
          <Coach
            key={inDraw ? "draw" : "fool"}
            game={GAME}
            id={inDraw ? "draw" : "fool"}
            steps={
              inDraw
                ? [
                    {
                      text: `Draw a big ${snap.asked} on the canvas. The clock starts when you do.`,
                      done: digit !== null || phase !== "draw",
                    },
                    {
                      text: `Watch the bars. Submit once ${snap.asked} leads with ${percent(rule.confidence)} or more.`,
                      done: phase !== "draw",
                    },
                  ]
                : [
                    {
                      text: `Draw a ${level.from} the network can read, or use a sample.`,
                      done: (digit === level.from && confidence >= LOCK_CONFIDENCE) || phase !== "setup",
                    },
                    { text: "It reads your digit. Press Start attack.", done: phase !== "setup" },
                    {
                      text: `Now add a little ink to push it toward ${level.to}. The weak spots switch shows where it helps most.`,
                      done: snap.cost > 0 || phase === "fooled",
                    },
                    {
                      text: `Keep going until ${level.to} leads with ${percent(FOOL_CONFIDENCE)}. Undo anything that does not help.`,
                      done: phase === "fooled" || phase === "foolOver",
                    },
                  ]
            }
          />
          <LiveText text={digit === null ? "" : `The network sees ${digit}, ${percent(confidence)} confident.`} />
          {phase === "attack" && <Tools engine={engine} snap={snap} />}
          <Paper engine={engine} snap={snap} />
          {/* On narrow screens the full panel is below the fold, so repeat its verdict here. */}
          <p className="text-sm text-muted lg:hidden">
            {digit === null ? (
              "The network sees nothing yet."
            ) : (
              <>
                The network sees <span className="font-mono text-lg text-ink">{digit}</span>, {measured(confidence)}{" "}
                confident.
              </>
            )}
          </p>
          {phase === "draw" && (
            <Meter label="Time left" value={snap.timeLeft / rule.seconds} text={`${snap.timeLeft.toFixed(1)}s`} />
          )}
          {(phase === "attack" || phase === "fooled" || phase === "foolOver") && (
            <Meter
              label="Budget used"
              value={snap.cost / level.budget}
              text={`${spent(snap.cost)} of ${percent(level.budget)}`}
            />
          )}
          <Results engine={engine} snap={snap} />
          <Actions engine={engine} snap={snap} />
        </div>
      </div>
      <div className="space-y-4">
        <Opinion snap={snap} highlight={inDraw ? snap.asked : phase === "setup" ? level.from : level.to} />
      </div>
    </div>
  );
}

const Digit = ({ children }: { children: ReactNode }) => (
  <span className="mx-0.5 font-mono text-2xl text-[var(--accent)]">{children}</span>
);

function Paper({ engine, snap }: { engine: ClassifierEngine; snap: Snapshot }) {
  const paper = useSurface(CANVAS_SIZE, CANVAS_SIZE);
  const [cursor, setCursor] = useState<Point | null>(null);

  const canPause = !snap.paused && (snap.phase === "draw" || snap.phase === "setup" || snap.phase === "attack");
  const away = useAutoPause(canPause, () => engine.setPaused(true));
  useShortcuts({
    p: (canPause || snap.paused) && (() => engine.setPaused(!snap.paused)),
    u: snap.canUndo && (() => engine.undo()),
    s: snap.phase === "setup" && (() => engine.useSample()),
    w: snap.phase === "attack" && (() => engine.setHint(!snap.hint)),
  });
  useAnimation({
    active: snap.active,
    surfaces: [paper],
    advance: (dt) => {
      engine.flush();
      engine.tick(dt);
    },
    draw: () => {
      const ctx = paper.begin();
      if (!ctx) return;
      drawPaper(ctx, {
        base: engine.base,
        actions: engine.actions,
        map: snap.map,
        input: snap.prediction.input,
        frame: snap.prediction.frame,
        cursor: cursor && { at: cursor, down: engine.penIsDown },
      });
    },
  });

  const at = (e: { clientX: number; clientY: number; currentTarget: Element }) =>
    pointerPosition(e, CANVAS_SIZE, CANVAS_SIZE);

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setCursor(null);
    engine.penDown(at(e));
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!engine.penIsDown || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const { currentTarget } = e;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of events.length > 0 ? events : [e.nativeEvent]) {
      engine.penMove(at({ clientX: p.clientX, clientY: p.clientY, currentTarget }));
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const p = cursor ?? { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      const clamp = (v: number) => Math.max(5, Math.min(CANVAS_SIZE - 5, v));
      const next = { x: clamp(p.x + arrow[0] * 8), y: clamp(p.y + arrow[1] * 8) };
      setCursor(next);
      engine.penMove(next);
    } else if (e.key === " ") {
      e.preventDefault();
      setCursor(p);
      if (engine.penIsDown) engine.penUp();
      else engine.penDown(p);
    } else if (e.key === "Enter") {
      e.preventDefault();
      engine.penUp();
      if (snap.phase === "draw") engine.submit();
      else if (snap.phase === "setup") engine.lock();
    } else if (e.key === "Backspace") {
      e.preventDefault();
      engine.penUp();
      engine.undo();
    }
  };

  return (
    <div className="relative">
      <Canvas
        surface={paper}
        tabIndex={0}
        role="application"
        aria-label="Drawing canvas. Arrow keys move the pen, Space puts it down or lifts it, Enter submits, Backspace undoes."
        className="block aspect-square w-full touch-none cursor-crosshair rounded-lg border border-edge bg-panel"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => engine.penUp()}
        onPointerCancel={() => engine.penUp()}
        onKeyDown={onKeyDown}
        onBlur={() => {
          engine.penUp();
          setCursor(null);
        }}
      />
      {snap.paused && <Badge>{away ? "Paused while you were away" : "Paused"}</Badge>}
      {snap.waiting && !snap.paused && <Badge>Clock starts when you draw</Badge>}
    </div>
  );
}

function Actions({ engine, snap }: { engine: ClassifierEngine; snap: Snapshot }) {
  const { phase, paused, prediction } = snap;
  const editing = phase === "draw" || phase === "setup" || phase === "attack";
  const { from } = FOOL_LEVELS[snap.level];
  const ready = phase === "setup" && prediction.digit === from && prediction.confidence >= LOCK_CONFIDENCE;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {phase === "draw" && (
          <Button variant="primary" disabled={paused || prediction.digit === null} onClick={() => engine.submit()}>
            Submit
          </Button>
        )}
        {phase === "setup" && (
          <>
            <Button variant="primary" disabled={paused || !ready} onClick={() => engine.lock()}>
              Start attack
            </Button>
            <Button disabled={paused} onClick={() => engine.useSample()}>
              Use a sample {from}
            </Button>
          </>
        )}
        {editing && (
          <>
            <Button disabled={!snap.canUndo} onClick={() => engine.undo()}>
              Undo
            </Button>
            <Button disabled={!snap.canUndo} onClick={() => engine.clear()}>
              {phase === "attack" ? "Clear changes" : "Clear"}
            </Button>
            <Button onClick={() => engine.setPaused(!paused)}>{paused ? "Resume" : "Pause"}</Button>
          </>
        )}
        {phase === "attack" && (
          <Button disabled={paused} onClick={() => engine.restartLevel()}>
            New digit
          </Button>
        )}
        <span className="ml-auto flex">
          <Button
            variant="quiet"
            onClick={() =>
              phase === "draw" || phase === "drawResult" || phase === "drawOver"
                ? engine.startDraw()
                : engine.startFool()
            }
          >
            Reset
          </Button>
          <Button variant="quiet" onClick={() => engine.toTitle()}>
            Change mode
          </Button>
        </span>
      </div>
      {phase === "setup" && (
        <p className="text-sm text-muted">
          The attack unlocks once the network reads your {from} with at least {percent(LOCK_CONFIDENCE)} confidence.
        </p>
      )}
      {phase === "attack" && (
        <p className="text-sm text-muted" role="status">
          {snap.blocked
            ? "That would go over budget. Undo something, or erase ink you added."
            : `The attack works when the target leads with at least ${percent(FOOL_CONFIDENCE)}. Starting over with a new digit ends your streak.`}
        </p>
      )}
    </>
  );
}

function Tools({ engine, snap }: { engine: ClassifierEngine; snap: Snapshot }) {
  const tools: { value: Tool; label: string }[] = [
    { value: "pen", label: "Fine pen" },
    { value: "eraser", label: "Eraser" },
    { value: "speckle", label: "Noise" },
  ];
  return (
    <div>
      <Choice label="Attack tool" value={snap.tool} options={tools} onChange={(t) => engine.setTool(t)} />
      <div className="mt-1">
        <Toggle label="Show the network's weak spots" checked={snap.hint} onChange={(on) => engine.setHint(on)} />
      </div>
      <p className="text-xs leading-snug text-muted">
        Add ink on blue plus cells and erase red minus cells.
        {snap.hintUsed ? " The thrift bonus is halved for this level." : " Using this halves the thrift bonus."}
      </p>
    </div>
  );
}

function Opinion({ snap, highlight }: { snap: Snapshot; highlight: number }) {
  const { prediction } = snap;
  const surface = useSurface(GRID, GRID);
  useEffect(() => {
    const draw = () => {
      const ctx = surface.begin();
      if (ctx) drawModelInput(ctx, prediction.input);
    };
    draw();
    return surface.whenResized(draw);
  }, [surface, prediction]);
  return (
    <Panel title="What the network thinks">
      <div className="flex items-center gap-4">
        <Canvas
          surface={surface}
          role="img"
          aria-label="The 14 by 14 pixel image the network receives"
          className="size-28 shrink-0 rounded-md border border-line"
        />
        <p className="text-sm">
          {prediction.digit === null ? (
            "Not enough ink to judge, so every digit is equally likely."
          ) : (
            <>
              <span className="block font-mono text-4xl">{prediction.digit}</span>
              <span className="mt-1 block text-muted">{measured(prediction.confidence)} confident</span>
            </>
          )}
        </p>
      </div>
      <ul className="mt-4 space-y-1.5" aria-label="Confidence for each digit">
        {prediction.probabilities.map((p, digit) => {
          const lead = digit === prediction.digit;
          return (
            <li key={digit} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-2 text-sm">
              <span className="font-mono">
                {digit}
                {digit === highlight && <span className="ml-1.5 font-sans text-xs text-muted">target</span>}
              </span>
              <span className="h-4 overflow-hidden rounded-sm bg-raised">
                <span
                  className={`block h-full ${lead ? "bg-[var(--accent)]" : "bg-edge"}`}
                  style={{ width: `${p * 100}%` }}
                />
              </span>
              <span className="text-right font-mono text-xs tabular-nums">{(p * 100).toFixed(1)}%</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">The small image is exactly what the network receives: 14 by 14 pixels.</p>
    </Panel>
  );
}

function resultText(snap: Snapshot): string {
  const mode =
    snap.phase === "drawOver"
      ? `Draw mode, ${snap.drawn} digits read`
      : `Fool mode, all ${FOOL_LEVELS.length} levels fooled`;
  return `Fool the Classifier, ${mode}: ${snap.score} points, best streak ${snap.bestStreak}. ${window.location.origin}${window.location.pathname}`;
}

function Results({ engine, snap }: { engine: ClassifierEngine; snap: Snapshot }) {
  const { verdict: v, phase } = snap;
  if (!v) return null;
  if (phase === "drawResult" || phase === "drawOver") {
    const over = phase === "drawOver";
    const finished = snap.drawn >= DRAW_LEVELS.length * DIGITS_PER_LEVEL;
    const saw = v.digit === null ? "It saw nothing to read." : `It saw a ${v.digit} at ${measured(v.confidence)}.`;
    return (
      <ResultCard
        key={`${phase}-${snap.drawn}-${snap.misses}`}
        title={
          over
            ? finished
              ? `All levels cleared: ${snap.score} points`
              : `Run over: ${snap.score} points`
            : v.passed
              ? `+${v.points} points`
              : v.timedOut
                ? "Out of time"
                : "Missed"
        }
        actions={
          over ? (
            <>
              <Button variant="primary" onClick={() => engine.startDraw()}>
                Play again
              </Button>
              <CopyButton label="Copy result" text={() => resultText(snap)} />
            </>
          ) : (
            <Button variant="primary" onClick={() => engine.nextDigit()}>
              Next digit
            </Button>
          )
        }
      >
        <p>
          You were asked for a {v.asked}. {saw}
        </p>
        {v.passed ? (
          <p>
            +{v.points}: {v.reason}.
          </p>
        ) : (
          <p>
            It needed to read {v.asked} with at least {percent(DRAW_LEVELS[snap.level].confidence)} confidence.
          </p>
        )}
        {over && (
          <p>
            {snap.drawn} digits drawn, best streak {snap.bestStreak}.
          </p>
        )}
      </ResultCard>
    );
  }
  if (phase !== "fooled" && phase !== "foolOver") return null;
  const { from, budget } = FOOL_LEVELS[snap.level];
  return (
    <ResultCard
      key={`fool-${snap.level}`}
      title={phase === "foolOver" ? `Every level fooled: ${snap.score} points` : `Fooled: +${v.points} points`}
      actions={
        phase === "foolOver" ? (
          <>
            <Button variant="primary" onClick={() => engine.startFool()}>
              Play again
            </Button>
            <CopyButton label="Copy result" text={() => resultText(snap)} />
          </>
        ) : (
          <Button variant="primary" onClick={() => engine.nextLevel()}>
            Next level
          </Button>
        )
      }
    >
      <p>
        The network now reads your {from} as a {v.digit} at {measured(v.confidence)}. You used {spent(snap.cost)} of the{" "}
        {percent(budget)} budget. Can you still read the {from}?
      </p>
      <p>
        +{v.points}: {v.reason}.
      </p>
    </ResultCard>
  );
}
