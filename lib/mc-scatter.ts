// ============================================================
// MONTE CARLO SCATTER ENGINE — Adaptive Forced-Detection Photon Transport
//
// v7.0: Adaptive photon budget, stratified spectral sampling,
//       photon splitting, batch-over-batch convergence.
//
// References:
//   - Klein-Nishina: Z Physik 52, 853 (1929)
//   - Kahn rejection method: Cashwell & Everett, "Practical Methods" (1959)
//   - Forced detection (NEE): Kalos & Whitlock, "Monte Carlo Methods" (2008)
//   - Variance reduction: Bielajew, "Fundamentals of MC Transport" (2001)
//   - Stratified sampling: Pharr & Humphreys, "PBR" (2016) Ch.13
// ============================================================

import { createPRNG } from "./mc-prng";
import { interpTable, interpAlbedo, spectrumMeanAlbedo, type SpectrumBin } from "./physics";

// --- Types ---

export interface MCScatterConfig {
  // Adaptive budget
  minPhotons: number;          // minimum before checking convergence (default 500)
  maxPhotons: number;          // hard budget cap (default 20000)
  initialBatchSize: number;    // first batch size (default 500)
  batchGrowthFactor: number;   // multiply batch size each round (default 1.5)

  // Transport
  maxBounces: number;
  energyCutoff: number;        // keV

  // Variance reduction
  russianRouletteThreshold: number;
  russianRouletteSurvival: number;
  splittingThreshold: number;  // weight above which photon splits (default 3.0)
  splittingFactor: number;     // number of children (default 2)

  // Convergence
  convergenceTarget: number;   // target relative error (default 0.03)
  convergenceMaxErr: number;   // max acceptable error (default 0.05)

  // Sampling
  nStrataBins: number;         // strata for spectral sampling (default 10)
  seed: number;

  // Legacy compatibility
  nPhotons?: number;           // maps to maxPhotons if set
  batchSize?: number;          // maps to initialBatchSize if set
}

export interface MCRoom {
  L: number; W: number; H: number;
  sourcePos: [number, number, number];
  detectorPos: [number, number, number];
  detectorRadius: number;
  wallMaterial: string;
}

interface MCPhoton {
  pos: [number, number, number];
  dir: [number, number, number];
  E: number;
  weight: number;
  bounces: number;
}

interface WallHit {
  t: number;
  hitPos: [number, number, number];
  normal: [number, number, number];
  material: string;
}

export interface MCRunningStats {
  n: number;
  mean: number;
  M2: number;
  orderSums: number[];
}

export type ConvergenceQuality = "excellent" | "good" | "marginal" | "poor";

export interface MCScatterResult {
  scatterFrac: number;
  convergenceStdErr: number;
  nPhotonsSimulated: number;
  nPhotonsScored: number;
  meanScatteredE: number;
  elapsedMs: number;
  isConverged: boolean;
  convergenceQuality: ConvergenceQuality;
  orderContributions: number[];
}

// Batch-over-batch convergence tracker
interface BatchConvergenceTracker {
  batchMeans: number[];
  batchSizes: number[];
  windowSize: number;
}

// --- Constants ---

const ELECTRON_REST_MASS = 511; // keV
const TWO_PI = 2 * Math.PI;

export const DEFAULT_MC_CONFIG: MCScatterConfig = {
  minPhotons: 500,
  maxPhotons: 20000,
  initialBatchSize: 500,
  batchGrowthFactor: 1.5,
  maxBounces: 8,
  energyCutoff: 5,
  russianRouletteThreshold: 0.1,
  russianRouletteSurvival: 0.4,
  splittingThreshold: 3.0,
  splittingFactor: 2,
  convergenceTarget: 0.03,
  convergenceMaxErr: 0.05,
  nStrataBins: 10,
  seed: 42,
};

/** Resolve legacy config fields to new adaptive config */
function resolveConfig(input: Partial<MCScatterConfig>): MCScatterConfig {
  const base = { ...DEFAULT_MC_CONFIG };
  const merged = { ...base, ...input };
  // Legacy compat: nPhotons → maxPhotons, batchSize → initialBatchSize
  if (input.nPhotons !== undefined && input.maxPhotons === undefined) {
    merged.maxPhotons = input.nPhotons;
  }
  if (input.batchSize !== undefined && input.initialBatchSize === undefined) {
    merged.initialBatchSize = input.batchSize;
  }
  return merged;
}

// --- Klein-Nishina Sampling (Kahn rejection method) ---

/**
 * Sample Compton scatter angle from Klein-Nishina distribution.
 * Kahn's rejection method is efficient for E < 2 MeV (acceptance >60%).
 */
function sampleComptonAngle(E_keV: number, rand: () => number): { cosTheta: number; scatteredE: number } {
  const alpha = E_keV / ELECTRON_REST_MASS;
  const a1 = 1 + 2 * alpha;

  while (true) {
    const r1 = rand(), r2 = rand(), r3 = rand();

    if (r1 < (a1 / (a1 + 0.5))) {
      const t = 1 + 2 * alpha * r2;
      if (r3 <= 4 * (1 / t - 1 / (t * t))) {
        const cosTheta = 1 - (t - 1) / alpha;
        const scatteredE = E_keV / t;
        return { cosTheta: Math.max(-1, Math.min(1, cosTheta)), scatteredE };
      }
    } else {
      const t = a1 / (1 + 2 * alpha * r2);
      const cosTheta = 1 - (t - 1) / alpha;
      if (r3 <= 0.5 * (cosTheta * cosTheta + 1 / t)) {
        const scatteredE = E_keV / t;
        return { cosTheta: Math.max(-1, Math.min(1, cosTheta)), scatteredE };
      }
    }
  }
}

/**
 * Klein-Nishina differential cross section (normalized).
 * dσ/dΩ ∝ (E'/E)² × (E'/E + E/E' - sin²θ)
 */
function kleinNishinaDiffXS(E_keV: number, cosTheta: number): number {
  const alpha = E_keV / ELECTRON_REST_MASS;
  const ratio = 1 / (1 + alpha * (1 - cosTheta));
  const sinSq = 1 - cosTheta * cosTheta;
  return ratio * ratio * (ratio + 1 / ratio - sinSq);
}

// --- Stratified Spectral Sampling ---

/**
 * Build strata boundaries for stratified spectral sampling.
 * Divides the spectral CDF into nStrata equal-probability regions.
 */
function buildStrata(cdf: number[], nStrata: number): { lo: number; hi: number }[] {
  const strata: { lo: number; hi: number }[] = [];
  for (let s = 0; s < nStrata; s++) {
    strata.push({ lo: s / nStrata, hi: (s + 1) / nStrata });
  }
  return strata;
}

/**
 * Sample energy from a specific stratum of the spectral CDF.
 * Ensures uniform coverage of the full energy spectrum even with few photons.
 */
function stratifiedSpectralSample(
  specBins: SpectrumBin[], cdf: number[],
  strata: { lo: number; hi: number }[], strataIndex: number,
  rand: () => number,
): number {
  if (!specBins.length || !cdf.length) return 0;
  const s = strata[strataIndex % strata.length];
  const r = s.lo + (s.hi - s.lo) * rand();
  let eIdx = cdf.findIndex(c => c >= r);
  if (eIdx < 0) eIdx = cdf.length - 1;
  return specBins[eIdx].E;
}

// --- Ray-Box Intersection (Slab Method) ---

function traceToWall(photon: MCPhoton, room: MCRoom): WallHit | null {
  const { pos, dir } = photon;
  const bounds: [number, number][] = [[0, room.L], [0, room.W], [0, room.H]];
  const normals: [number, number, number][] = [
    [-1, 0, 0], [1, 0, 0],
    [0, -1, 0], [0, 1, 0],
    [0, 0, -1], [0, 0, 1],
  ];

  let tMin = Infinity;
  let hitNormal: [number, number, number] = [0, 0, 0];

  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(dir[axis]) < 1e-12) continue;
    for (let side = 0; side < 2; side++) {
      const wall = bounds[axis][side];
      const t = (wall - pos[axis]) / dir[axis];
      if (t > 1e-8 && t < tMin) {
        let inside = true;
        for (let a2 = 0; a2 < 3; a2++) {
          if (a2 === axis) continue;
          const p = pos[a2] + t * dir[a2];
          if (p < -0.001 || p > bounds[a2][1] + 0.001) { inside = false; break; }
        }
        if (inside) {
          tMin = t;
          hitNormal = normals[axis * 2 + side];
        }
      }
    }
  }

  if (tMin === Infinity) return null;

  const hitPos: [number, number, number] = [
    pos[0] + tMin * dir[0],
    pos[1] + tMin * dir[1],
    pos[2] + tMin * dir[2],
  ];

  return { t: tMin, hitPos, normal: hitNormal, material: room.wallMaterial };
}

// --- Forced Detection (Next-Event Estimation) ---

function forcedDetection(
  scatterPos: [number, number, number],
  E_keV: number,
  weight: number,
  incidentDir: [number, number, number],
  room: MCRoom,
): number {
  const dx = room.detectorPos[0] - scatterPos[0];
  const dy = room.detectorPos[1] - scatterPos[1];
  const dz = room.detectorPos[2] - scatterPos[2];
  const dist2 = dx * dx + dy * dy + dz * dz;
  if (dist2 < 0.0001) return 0;
  const dist = Math.sqrt(dist2);

  const toDetX = dx / dist, toDetY = dy / dist, toDetZ = dz / dist;
  const cosTheta = incidentDir[0] * toDetX + incidentDir[1] * toDetY + incidentDir[2] * toDetZ;
  const dSigma = kleinNishinaDiffXS(E_keV, cosTheta);
  const detArea = Math.PI * room.detectorRadius * room.detectorRadius;
  const geoFactor = detArea / (4 * Math.PI * dist2);

  return weight * dSigma * geoFactor;
}

// --- Direction Sampling ---

function sampleBeamDirection(
  solidAngleFrac: number,
  rand: () => number,
): [number, number, number] {
  const cosHalfAngle = 1 - 2 * solidAngleFrac;
  const cosTheta = cosHalfAngle + (1 - cosHalfAngle) * rand();
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  const phi = TWO_PI * rand();

  return [
    sinTheta * Math.cos(phi),
    sinTheta * Math.sin(phi),
    cosTheta,
  ];
}

function sampleLambertian(normal: [number, number, number], rand: () => number): [number, number, number] {
  const cosTheta = Math.sqrt(rand());
  const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
  const phi = TWO_PI * rand();

  const [nx, ny, nz] = normal;
  const [tx, ty, tz] = Math.abs(nx) < 0.9 ? [1, 0, 0] as const : [0, 1, 0] as const;
  const bx = ny * tz - nz * ty;
  const by = nz * tx - nx * tz;
  const bz = nx * ty - ny * tx;
  const bLen = Math.sqrt(bx * bx + by * by + bz * bz);
  const ux = bx / bLen, uy = by / bLen, uz = bz / bLen;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;

  return [
    sinTheta * Math.cos(phi) * ux + sinTheta * Math.sin(phi) * vx + cosTheta * nx,
    sinTheta * Math.cos(phi) * uy + sinTheta * Math.sin(phi) * vy + cosTheta * ny,
    sinTheta * Math.cos(phi) * uz + sinTheta * Math.sin(phi) * vz + cosTheta * nz,
  ];
}

// --- Single Photon Simulation with Splitting ---

function simulatePhoton(
  startE: number,
  solidAngleFrac: number,
  room: MCRoom,
  config: MCScatterConfig,
  rand: () => number,
): { scores: number[]; totalScore: number } {
  const scores: number[] = [];
  let totalScore = 0;

  // Use a stack for splitting support (avoids recursion)
  const stack: MCPhoton[] = [{
    pos: [...room.sourcePos],
    dir: sampleBeamDirection(solidAngleFrac, rand),
    E: startE,
    weight: 1.0,
    bounces: 0,
  }];

  let totalDescendants = 0;
  const maxDescendants = config.maxBounces * config.splittingFactor * 2; // cap total work

  while (stack.length > 0 && totalDescendants < maxDescendants) {
    const photon = stack.pop()!;
    totalDescendants++;

    while (photon.bounces < config.maxBounces && photon.E >= config.energyCutoff) {
      const hit = traceToWall(photon, room);
      if (!hit) break;

      photon.pos = hit.hitPos;

      const albedo = interpAlbedo(hit.material, photon.E);
      if (rand() >= albedo) break; // photoelectric absorption

      const { cosTheta, scatteredE } = sampleComptonAngle(photon.E, rand);

      // Forced detection score
      const fdScore = forcedDetection(
        photon.pos, scatteredE, photon.weight,
        photon.dir, room,
      );
      totalScore += fdScore;
      while (scores.length <= photon.bounces) scores.push(0);
      scores[photon.bounces] += fdScore;

      // Update photon state
      photon.E = scatteredE;
      const inwardNormal: [number, number, number] = [-hit.normal[0], -hit.normal[1], -hit.normal[2]];
      photon.dir = sampleLambertian(inwardNormal, rand);
      photon.weight *= albedo;
      photon.bounces++;

      // Splitting: high-weight photons spawn children
      if (photon.weight > config.splittingThreshold && stack.length < maxDescendants) {
        const nChildren = config.splittingFactor;
        const childWeight = photon.weight / (nChildren + 1); // parent keeps 1 share
        photon.weight = childWeight;
        for (let c = 0; c < nChildren; c++) {
          stack.push({
            pos: [...photon.pos],
            dir: sampleLambertian(inwardNormal, rand), // different direction per child
            E: photon.E,
            weight: childWeight,
            bounces: photon.bounces,
          });
        }
      }

      // Russian roulette for low-weight photons
      if (photon.weight < config.russianRouletteThreshold) {
        if (rand() < config.russianRouletteSurvival) {
          photon.weight /= config.russianRouletteSurvival;
        } else {
          break;
        }
      }
    }
  }

  return { scores, totalScore };
}

// --- Convergence ---

function initBatchTracker(windowSize: number = 4): BatchConvergenceTracker {
  return { batchMeans: [], batchSizes: [], windowSize };
}

function updateBatchTracker(tracker: BatchConvergenceTracker, batchMean: number, batchSize: number): void {
  tracker.batchMeans.push(batchMean);
  tracker.batchSizes.push(batchSize);
}

/**
 * Check batch-over-batch convergence.
 * Computes coefficient of variation across the last `windowSize` batch means.
 * More robust than single-pass Welford — detects oscillations.
 */
function checkBatchConvergence(tracker: BatchConvergenceTracker): { converged: boolean; cv: number } {
  if (tracker.batchMeans.length < tracker.windowSize) return { converged: false, cv: 1 };

  const recent = tracker.batchMeans.slice(-tracker.windowSize);
  const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
  if (mean <= 0) return { converged: false, cv: 1 };

  const variance = recent.reduce((s, v) => s + (v - mean) ** 2, 0) / (recent.length - 1);
  const cv = Math.sqrt(variance) / mean;

  return { converged: cv < 0.02, cv };
}

function classifyConvergence(relErr: number): ConvergenceQuality {
  if (relErr < 0.01) return "excellent";
  if (relErr < 0.03) return "good";
  if (relErr < 0.05) return "marginal";
  return "poor";
}

// --- Batch Runner with Running Statistics ---

export function initRunningStats(): MCRunningStats {
  return { n: 0, mean: 0, M2: 0, orderSums: [] };
}

/**
 * Run a batch of MC photons with stratified sampling and Welford statistics.
 */
export function runMCBatch(
  specBins: SpectrumBin[],
  solidAngleFrac: number,
  room: MCRoom,
  config: MCScatterConfig,
  stats: MCRunningStats,
  batchSize: number,
): { stats: MCRunningStats; result: MCScatterResult; batchMean: number } {
  const startTime = performance.now();
  const rand = createPRNG(config.seed + stats.n);

  // Pre-compute CDF and strata
  const totalI = specBins.reduce((s, b) => s + b.intensity, 0);
  const cdf: number[] = [];
  let cum = 0;
  for (const b of specBins) {
    cum += b.intensity / totalI;
    cdf.push(cum);
  }
  const strata = buildStrata(cdf, config.nStrataBins);

  let scored = 0;
  let energySum = 0;
  let batchScoreSum = 0;

  for (let i = 0; i < batchSize; i++) {
    // Stratified spectral sampling
    const startE = stratifiedSpectralSample(specBins, cdf, strata, stats.n + i, rand);

    const { scores, totalScore } = simulatePhoton(startE, solidAngleFrac, room, config, rand);

    batchScoreSum += totalScore;

    if (totalScore > 0) {
      scored++;
      energySum += startE;
    }

    // Welford online update
    stats.n++;
    const delta = totalScore - stats.mean;
    stats.mean += delta / stats.n;
    const delta2 = totalScore - stats.mean;
    stats.M2 += delta * delta2;

    // Per-order accumulation
    for (let o = 0; o < scores.length; o++) {
      while (stats.orderSums.length <= o) stats.orderSums.push(0);
      stats.orderSums[o] += scores[o];
    }
  }

  const variance = stats.n > 1 ? stats.M2 / (stats.n - 1) : 0;
  const stdErr = stats.n > 0 ? Math.sqrt(variance / stats.n) : 0;
  const relErr = stats.mean > 0 ? stdErr / stats.mean : 1;
  const batchMean = batchSize > 0 ? batchScoreSum / batchSize : 0;

  const result: MCScatterResult = {
    scatterFrac: stats.mean,
    convergenceStdErr: relErr,
    nPhotonsSimulated: stats.n,
    nPhotonsScored: scored,
    meanScatteredE: scored > 0 ? energySum / scored : 0,
    elapsedMs: performance.now() - startTime,
    isConverged: relErr < config.convergenceTarget && stats.n >= config.minPhotons,
    convergenceQuality: classifyConvergence(relErr),
    orderContributions: stats.orderSums.map(s => s / Math.max(stats.n, 1)),
  };

  return { stats, result, batchMean };
}

/**
 * Run full adaptive MC simulation.
 *
 * Adaptive loop:
 * 1. Run initialBatchSize photons
 * 2. Check convergence via Welford relErr AND batch-over-batch stability
 * 3. If not converged, grow batch by batchGrowthFactor, continue
 * 4. Stop at maxPhotons regardless
 */
export function runMCScatter(
  specBins: SpectrumBin[],
  solidAngleFrac: number,
  room: MCRoom,
  config: MCScatterConfig | Partial<MCScatterConfig> = DEFAULT_MC_CONFIG,
): MCScatterResult {
  const cfg = resolveConfig(config as Partial<MCScatterConfig>);
  let stats = initRunningStats();
  let result: MCScatterResult | null = null;
  const tracker = initBatchTracker(4);
  let currentBatchSize = cfg.initialBatchSize;
  const globalStart = performance.now();

  while (stats.n < cfg.maxPhotons) {
    const remaining = cfg.maxPhotons - stats.n;
    const size = Math.min(Math.round(currentBatchSize), remaining);
    if (size <= 0) break;

    const r = runMCBatch(specBins, solidAngleFrac, room, cfg, stats, size);
    stats = r.stats;
    result = r.result;
    updateBatchTracker(tracker, r.batchMean, size);

    // Check convergence: Welford relErr + batch stability
    if (stats.n >= cfg.minPhotons) {
      const { converged: batchStable } = checkBatchConvergence(tracker);
      const welfordOk = result.convergenceStdErr < cfg.convergenceTarget;

      if (welfordOk && batchStable) {
        result.isConverged = true;
        break;
      }

      // Also accept if Welford alone says < maxErr and we have enough batches
      if (result.convergenceStdErr < cfg.convergenceMaxErr && tracker.batchMeans.length >= 3) {
        result.isConverged = true;
        break;
      }
    }

    // Grow batch size for next round
    currentBatchSize *= cfg.batchGrowthFactor;
  }

  if (result) {
    result.elapsedMs = performance.now() - globalStart;
    result.convergenceQuality = classifyConvergence(result.convergenceStdErr);
  }

  return result ?? {
    scatterFrac: 0, convergenceStdErr: 1, nPhotonsSimulated: 0,
    nPhotonsScored: 0, meanScatteredE: 0, elapsedMs: 0,
    isConverged: false, convergenceQuality: "poor" as ConvergenceQuality,
    orderContributions: [],
  };
}
