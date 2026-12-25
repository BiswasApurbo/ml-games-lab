"use client";

import { getSettings } from "./settings";

/** Notes in hertz, played one after another. Everything is synthesised here. */
const SOUNDS = {
  tap: [520],
  eat: [660, 880],
  win: [523, 659, 784, 1047],
  lose: [330, 262],
};

let audio: AudioContext | null = null;

/** Plays a short sound if the player turned sound on. */
export function playSound(name: keyof typeof SOUNDS) {
  if (!getSettings().sound) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const context = audio;
    SOUNDS[name].forEach((frequency, i) => {
      const at = context.currentTime + i * 0.09;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.type = "triangle";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.12, at + 0.01);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.17);
    });
  } catch {
    // A browser without audio still plays the game.
  }
}
