"use client";

import { load, save, useStored } from "./storage";
import { isFields } from "./validate";

export interface SiteSettings {
  sound: boolean;
  shortcuts: boolean;
}

const DEFAULTS: SiteSettings = { sound: false, shortcuts: true };

export function parseSettings(data: unknown): SiteSettings | null {
  if (!isFields(data)) return null;
  const pick = (name: keyof SiteSettings) => {
    const value = data[name];
    return typeof value === "boolean" ? value : DEFAULTS[name];
  };
  return { sound: pick("sound"), shortcuts: pick("shortcuts") };
}

export const getSettings = () => load("site:settings", parseSettings) ?? DEFAULTS;
export const useSettings = () => useStored("site:settings", parseSettings) ?? DEFAULTS;
export const changeSettings = (change: Partial<SiteSettings>) => save("site:settings", { ...getSettings(), ...change });
