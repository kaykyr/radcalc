// ============================================================
// XOSHIRO128** — Fast, seedable PRNG for Monte Carlo
// Period: 2^128, passes all BigCrush tests
// Source: Blackman & Vigna (2018)
// ============================================================

export function createPRNG(seed: number): () => number {
  // Initialize state from seed using splitmix32
  let s0 = seed >>> 0;
  const splitmix = (): number => {
    s0 = (s0 + 0x9e3779b9) >>> 0;
    let z = s0;
    z = (z ^ (z >>> 16)) >>> 0; z = Math.imul(z, 0x85ebca6b) >>> 0;
    z = (z ^ (z >>> 13)) >>> 0; z = Math.imul(z, 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };

  let a = splitmix(), b = splitmix(), c = splitmix(), d = splitmix();

  return (): number => {
    const result = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0;
    const t = (b << 9) >>> 0;
    c = (c ^ a) >>> 0;
    d = (d ^ b) >>> 0;
    b = (b ^ c) >>> 0;
    a = (a ^ d) >>> 0;
    c = (c ^ t) >>> 0;
    d = rotl(d, 11);
    return result / 4294967296; // [0, 1)
  };
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}
