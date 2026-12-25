/** Small checks for data that came from storage or a link and cannot be trusted. */
export type Fields = Record<string, unknown>;

export const isFields = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);

export const isNumber = (v: unknown, min = -Infinity, max = Infinity): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export const isCount = (v: unknown, max = 1e6): v is number => isNumber(v, 0, max) && Number.isInteger(v);

export const isNumbers = (v: unknown, max = 1e5): v is number[] =>
  Array.isArray(v) && v.length <= max && v.every((n) => isNumber(n));

/** Exact text form of 64-bit floats, so a restored run continues bit for bit. */
export function packFloats(values: Float64Array): string {
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

/** Returns null unless the text holds only finite numbers. */
export function unpackFloats(text: unknown): Float64Array<ArrayBuffer> | null {
  if (typeof text !== "string") return null;
  try {
    const raw = atob(text);
    if (raw.length % 8 !== 0) return null;
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const values = new Float64Array(bytes.buffer);
    return values.every(Number.isFinite) ? values : null;
  } catch {
    return null;
  }
}

/** Reads a number from a link, or `fallback` if it is missing or out of range. */
export function numberParam(params: URLSearchParams, name: string, min: number, max: number, fallback: number) {
  const text = params.get(name);
  const value = Number(text);
  return text !== null && text !== "" && isNumber(value, min, max) ? value : fallback;
}

/** Today's date where the player is, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
