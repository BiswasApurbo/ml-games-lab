# Fool the Classifier

An adversarial machine-learning game. First draw digits a neural network can read. Then make it misread them.

Route: `/games/fool-the-classifier`

## How to play

- **Draw mode**: draw the requested digit and submit it before time runs out. Later levels demand more confidence in less
  time. Three misses end the run.
- **Fool mode**: draw the starting digit (or use a sample), then add or erase ink until the network reads the target
  digit. The budget limits how much you may change. "Show the network's weak spots" marks where changes help most and
  halves the thrift bonus.
- Keyboard: focus the canvas, move with the arrow keys, press Space to put the pen down or lift it, Enter to submit, and
  Backspace to undo.
- Shortcuts: P pauses, U undoes, S writes a sample, and W shows weak spots.
- Your level and score are saved between digits, so you can leave and continue later.

## Model

A multilayer perceptron: 14 × 14 pixels, 96 hidden nodes (ReLU), 10 outputs (softmax). It is small and simple, and it is
not state of the art.

Preprocessing crops the drawing, scales its longer side to 10 cells, centres it on its weight, and averages it down to
14 × 14. With too little ink the network is not run, and every digit shows 10%.

| Training data                                               | Count |
| ----------------------------------------------------------- | ----- |
| MNIST digits, randomly rotated and stretched                | 8,504 |
| Digits generated from pen-stroke templates (`templates.ts`) | 6,000 |
| Scribbles and blobs labelled "no idea"                      | 1,500 |

Accuracy of the shipped weights on 1,496 MNIST digits kept out of training: **96.7%**. The test suite re-checks 150 of
them.

To retrain:

```bash
npm install --no-save mnist@1.1.0
```

```bash
npx tsx scripts/train-classifier.ts
```

## Attack

- **Cost** is ink added plus ink removed, divided by the original ink.
- **The hint** is the gradient of (target logit − strongest other logit) with respect to each input pixel, found by
  backpropagation.
- **Success** is read from the real prediction: the target must be the top class with at least 50% confidence.
- The tests run an automatic attacker (`attack.ts`) to show that every level can be won within its budget.

## Limitations

- The game cannot tell whether a person can still read the altered digit. The budget is a stand-in.
- Accuracy on your handwriting may be lower than on MNIST.
- Letters and doodles still get a digit, sometimes with high confidence.
- Confidence is the network's own score, not a calibrated probability.

## Files

`raster.ts` strokes to pixels, `preprocess.ts` pixels to model input, `mlp.ts` network and gradient, `classify.ts`
prediction, `engine.ts` modes, scoring, and saves, `achievements.ts` goals, `*.test.ts` tests.

Run and test instructions are in the [main README](../../../README.md).
