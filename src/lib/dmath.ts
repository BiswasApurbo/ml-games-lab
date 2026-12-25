/**
 * Deterministic math. JavaScript lets every engine round Math.sin, Math.tanh and
 * friends in its own way, and one different last digit is enough to send a long
 * simulation down another path. These versions use only + - * / and sqrt, which
 * IEEE 754 fixes exactly, so a shared seed replays the same run in any browser.
 */

export const PI = Math.PI;
const HALF_PI = PI / 2;
const LN2 = Math.LN2;

/** sin on [-pi/4, pi/4]. */
function sinCore(x: number) {
  const z = x * x;
  return (
    x *
    (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800)))))))
  );
}

/** cos on [-pi/4, pi/4]. */
function cosCore(x: number) {
  const z = x * x;
  return (
    1 +
    z *
      (-1 / 2 +
        z *
          (1 / 24 +
            z * (-1 / 720 + z * (1 / 40320 + z * (-1 / 3628800 + z * (1 / 479001600 + z * (-1 / 87178291200)))))))
  );
}

/** Accurate to about 1e-13 for the small angles used in the games. */
export function sin(angle: number): number {
  const turns = Math.floor(angle / HALF_PI + 0.5);
  const x = angle - turns * HALF_PI;
  switch (((turns % 4) + 4) % 4) {
    case 0:
      return sinCore(x);
    case 1:
      return cosCore(x);
    case 2:
      return -sinCore(x);
    default:
      return -cosCore(x);
  }
}

export const cos = (angle: number) => sin(angle + HALF_PI);

/** Brings an angle into [-pi, pi]. */
export function wrapAngle(angle: number): number {
  return angle - 2 * PI * Math.floor((angle + PI) / (2 * PI));
}

/** 1/13!, 1/12!, ... 1/0!, for the Taylor series of e^r. */
const [E13, E12, E11, E10, E9, E8, E7, E6, E5, E4, E3] = Array.from({ length: 11 }, (_, i) => {
  let factorial = 1;
  for (let n = 2; n <= 13 - i; n++) factorial *= n;
  return 1 / factorial;
});

/** 2^-1100 to 2^1100. Powers of two are exact, so scaling by them adds no rounding. */
const POWERS = Float64Array.from({ length: 2201 }, (_, i) => 2 ** (i - 1100));

export function exp(x: number): number {
  if (x > 700) return Infinity;
  if (x < -700) return 0;
  const k = Math.floor(x / LN2 + 0.5);
  const r = x - k * LN2;
  let sum = E13 * r + E12;
  sum = ((sum * r + E11) * r + E10) * r + E9;
  sum = ((sum * r + E8) * r + E7) * r + E6;
  sum = ((sum * r + E5) * r + E4) * r + E3;
  sum = ((sum * r + 0.5) * r + 1) * r + 1;
  return sum * POWERS[k + 1100];
}

export function tanh(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return -1;
  return x < 0 ? 2 / (exp(-2 * x) + 1) - 1 : 1 - 2 / (exp(2 * x) + 1);
}

/** Natural logarithm for finite x > 0. */
export function log(x: number): number {
  let k = 0;
  while (x < 0.7) {
    x *= 2;
    k--;
  }
  while (x > 1.4) {
    x /= 2;
    k++;
  }
  const t = (x - 1) / (x + 1);
  const z = t * t;
  let sum = 0;
  for (let n = 21; n > 0; n -= 2) sum = sum * z + 1 / n;
  return 2 * t * sum + k * LN2;
}

/** The angle of the vector (x, y), like Math.atan2. */
export function atan2(y: number, x: number): number {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let t = ay > ax ? ax / ay : ay / ax;
  // Two half-angle steps leave t small enough for a short series.
  t = t / (1 + Math.sqrt(1 + t * t));
  t = t / (1 + Math.sqrt(1 + t * t));
  const z = t * t;
  let sum = 0;
  for (let n = 21; n > 0; n -= 2) sum = 1 / n - z * sum;
  let angle = 4 * t * sum;
  if (ay > ax) angle = HALF_PI - angle;
  if (x < 0) angle = PI - angle;
  return y < 0 ? -angle : angle;
}
