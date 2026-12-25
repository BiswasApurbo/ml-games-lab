import type { Metadata } from "next";
import { GameShell } from "@/components/GameShell";
import { FoolTheClassifier } from "@/games/classifier/FoolTheClassifier";
import weights from "@/games/classifier/weights.json";
import { GAMES } from "@/lib/games";

const game = GAMES.classifier;
const { report, hidden } = weights;

export const metadata: Metadata = { title: game.title, description: game.pitch };

export default function ClassifierPage() {
  return (
    <GameShell game={game} notes={<Notes />}>
      <FoolTheClassifier />
    </GameShell>
  );
}

function Notes() {
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <>
      <p>
        The bars come from a small neural network running in this page. It has one hidden layer of {hidden} nodes and
        was trained for this game. It is not a large or state-of-the-art model, and its mistakes are the point.
      </p>
      <h3>From ink to prediction</h3>
      <ul>
        <li>Your drawing is cropped, scaled, and centred on its weight, then averaged down to 14 by 14 pixels.</li>
        <li>
          Those 196 values pass through {hidden} hidden nodes (ReLU) to 10 outputs. Softmax turns the outputs into
          percentages that add up to 100.
        </li>
        <li>With no ink, or only a speck, the network is not asked. All ten digits show 10%.</li>
      </ul>
      <h3>How it was trained</h3>
      <p>
        A TypeScript script in the repository trained it on {n(report.mnistTrain)} handwritten MNIST digits,{" "}
        {n(report.syntheticTrain)} digits generated from pen-stroke templates, and {n(report.junkTrain)} scribbles
        labelled &quot;no idea&quot;. On {n(report.heldOut)} MNIST digits it never trained on, the shipped weights are
        right {(report.heldOutAccuracy * 100).toFixed(1)}% of the time. Your handwriting is a different test, so expect
        more mistakes than that.
      </p>
      <h3>Why it can be fooled</h3>
      <p>
        The network does not know what a digit is. It weighs pixels, and some pixels sway it far more than they sway
        you. The hint finds them by backpropagation, the same calculus used in training, but asking &quot;which pixel
        changes would favour the target?&quot; instead of &quot;which weight changes would help?&quot;. Inputs altered
        this way are called adversarial examples. Large image models have the same weakness.
      </p>
      <h3>Fool mode rules</h3>
      <ul>
        <li>Budget counts ink added plus ink removed, as a share of the original ink.</li>
        <li>The crop is locked when the attack starts, so one stray dot cannot win by shifting the whole digit.</li>
        <li>You win only when the real prediction puts the target first with at least 50% confidence.</li>
      </ul>
      <h3>Limitations</h3>
      <ul>
        <li>
          The game cannot measure whether a person can still read the digit. The tight budget stands in for that, and
          the final judge is you.
        </li>
        <li>Confidence is not certainty. The network can be sure and wrong, which is what Fool mode shows.</li>
        <li>It only knows digits. A letter or a doodle still gets a digit, sometimes a confident one.</li>
        <li>The hint is only accurate for small changes, so it updates after every stroke.</li>
      </ul>
    </>
  );
}
