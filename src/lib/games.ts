export interface GameInfo {
  slug: string;
  title: string;
  pitch: string;
  algorithm: string;
  accent: string;
}

export const GAMES = {
  evolution: {
    slug: "evolution-arena",
    title: "Evolution Arena",
    pitch:
      "Breed creatures with tiny neural-network brains until they can feed themselves, then take the controls and try to out-eat your own champion.",
    algorithm: "Genetic algorithm + neural networks",
    accent: "var(--color-evo)",
  },
  classifier: {
    slug: "fool-the-classifier",
    title: "Fool the Classifier",
    pitch:
      "Draw digits a neural network can read. Then turn on it: change as little ink as you can and make it see a different number.",
    algorithm: "Multilayer perceptron + adversarial examples",
    accent: "var(--color-fool)",
  },
  rl: {
    slug: "rl-rescue",
    title: "RL Rescue",
    pitch:
      "Train a robot that knows nothing about the maze. Tune how it learns, then send it in for one rescue run with no more practice.",
    algorithm: "Tabular Q-learning",
    accent: "var(--color-rl)",
  },
} satisfies Record<string, GameInfo>;
