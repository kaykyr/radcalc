import { describe, it, expect } from "vitest";
import {
  generateSpectrum, calcOutputV3, spectrumTransmission, spectrumHVL, spectrumFfactor,
  calcPatientScatter, kleinNishinaDifferential,
  PATIENT_SCATTER_FRACTION, PATIENT_SCATTER_FRACTION_LEGACY,
  calcScatterRadiosity, calcScatterHybrid,
  calcLeakageMap, TUBE_PRESETS,
  runValidation, interpTable, safeDiv, safeSqrt,
  type SpectrumBin,
} from "./physics";

// Common test fixtures
const TARGET = "tungsten";
const GEN = "dc_const";
const ANODE = "17";
const FILT = 2.5;

function makeSpec(kVp = 80) {
  return generateSpectrum(kVp, GEN, TARGET, FILT);
}

// ============================================================
// BASELINE — Existing physics engine validation
// ============================================================

describe("Baseline physics", () => {
  it("generates valid spectrum for 80 kVp W target", () => {
    const s = makeSpec(80);
    expect(s.bins.length).toBeGreaterThan(10);
    expect(s.meanE).toBeGreaterThan(30);
    expect(s.meanE).toBeLessThan(60);
    for (const b of s.bins) {
      expect(b.E).toBeGreaterThan(0);
      expect(b.intensity).toBeGreaterThanOrEqual(0);
    }
  });

  it("calcOutputV3 returns plausible values for 80kVp/1mA W DC", () => {
    const o = calcOutputV3({ kVpPeak: 80, mA: 1, gen: GEN, target: TARGET, anode: ANODE, filtMmAl: FILT });
    expect(o.mR_h_1m).toBeGreaterThan(0);
    expect(o.uSv_h_1m).toBeGreaterThan(0);
    const mR_per_mAs = o.mR_h_1m / 3600;
    expect(mR_per_mAs).toBeGreaterThan(3);
    expect(mR_per_mAs).toBeLessThan(15);
  });

  it("spectrumTransmission attenuates correctly", () => {
    const s = makeSpec(80);
    const { trans } = spectrumTransmission(s.bins, "lead", 1.0);
    expect(trans).toBeGreaterThan(0);
    expect(trans).toBeLessThan(1);
    const { trans: trans2 } = spectrumTransmission(s.bins, "lead", 2.0);
    expect(trans2).toBeLessThan(trans);
  });

  it("HVL is physically plausible for 80 kVp", () => {
    const s = makeSpec(80);
    const hvl = spectrumHVL(s.bins, "aluminum");
    expect(hvl).toBeGreaterThan(2);
    expect(hvl).toBeLessThan(5);
  });

  it("runValidation: output errors within 25% for all reference points", () => {
    const results = runValidation();
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(Math.abs(r.errorPct)).toBeLessThan(25);
    }
  });

  it("runValidation: HVL errors within 25% where available", () => {
    const results = runValidation();
    for (const r of results) {
      if (r.hvlErrorPct !== undefined) {
        expect(Math.abs(r.hvlErrorPct)).toBeLessThan(25);
      }
    }
  });

  it("safeDiv and safeSqrt handle edge cases", () => {
    expect(safeDiv(10, 0)).toBe(0);
    expect(safeDiv(10, 0, 999)).toBe(999);
    expect(safeDiv(10, 2)).toBe(5);
    expect(safeSqrt(-1)).toBe(0);
    expect(safeSqrt(4)).toBe(2);
  });
});

// ============================================================
// PHASE 1 — Patient Scatter Improvements
// ============================================================

describe("Patient Scatter v7.0", () => {
  const spec80 = makeSpec(80);

  it("expanded SPR table has 32 points covering 20-150 keV", () => {
    const keys = Object.keys(PATIENT_SCATTER_FRACTION).map(Number).sort((a, b) => a - b);
    expect(keys.length).toBe(32);
    expect(keys[0]).toBe(20);
    expect(keys[keys.length - 1]).toBe(150);
  });

  it("expanded table is monotonically increasing", () => {
    const entries = Object.entries(PATIENT_SCATTER_FRACTION)
      .map(([k, v]) => [Number(k), v] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i][1]).toBeGreaterThanOrEqual(entries[i - 1][1]);
    }
  });

  it("new table matches legacy at overlapping energies", () => {
    const legacy = PATIENT_SCATTER_FRACTION_LEGACY;
    for (const [eStr, val] of Object.entries(legacy)) {
      const e = Number(eStr);
      const newVal = PATIENT_SCATTER_FRACTION[e];
      if (newVal !== undefined) {
        expect(newVal).toBeCloseTo(val, 4);
      }
    }
  });

  it("kleinNishinaDifferential returns 1.0 at 90°", () => {
    expect(kleinNishinaDifferential(70, 90)).toBeCloseTo(1.0, 3);
    expect(kleinNishinaDifferential(30, 90)).toBeCloseTo(1.0, 3);
    expect(kleinNishinaDifferential(150, 90)).toBeCloseTo(1.0, 3);
  });

  it("KN: forward scatter > backscatter > 90° (butterfly pattern)", () => {
    // KN differential cross section has minimum near 90°, not at 180°
    const forward = kleinNishinaDifferential(70, 0);
    const side = kleinNishinaDifferential(70, 90);
    const back = kleinNishinaDifferential(70, 180);
    expect(forward).toBeGreaterThan(back);
    expect(back).toBeGreaterThan(side); // KN minimum is near 90°
    expect(forward).toBeGreaterThan(side);
  });

  it("KN forward/back ratio increases with energy", () => {
    const ratio30 = kleinNishinaDifferential(30, 0) / kleinNishinaDifferential(30, 180);
    const ratio150 = kleinNishinaDifferential(150, 0) / kleinNishinaDifferential(150, 180);
    expect(ratio150).toBeGreaterThan(ratio30);
  });

  it("calcPatientScatter returns plausible SPR for standard conditions", () => {
    const result = calcPatientScatter({
      fieldSizeCm2: 400, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    expect(result.spr).toBeGreaterThan(0.01);
    expect(result.spr).toBeLessThan(5);
    expect(result.scatter_uSv_h).toBeGreaterThan(0);
    expect(result.thicknessFactor).toBeCloseTo(1.0, 1);
    expect(result.scatteredMeanE).toBeGreaterThan(0);
    expect(result.scatteredMeanE).toBeLessThan(spec80.meanE);
  });

  it("calcPatientScatter new fields are populated", () => {
    const result = calcPatientScatter({
      fieldSizeCm2: 400, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    expect(result.fieldSaturationFactor).toBeGreaterThan(0);
    expect(result.exitSpectrumMeanE).toBeGreaterThan(0);
  });

  it("field size saturation: 10x area gives less than 10x scatter", () => {
    const small = calcPatientScatter({
      fieldSizeCm2: 200, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    const large = calcPatientScatter({
      fieldSizeCm2: 2000, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    const ratio = large.scatter_uSv_h / small.scatter_uSv_h;
    expect(ratio).toBeLessThan(10);
    expect(ratio).toBeGreaterThan(2);
  });

  it("thickness: 30cm > 20cm > 10cm", () => {
    const make = (t: number) => calcPatientScatter({
      fieldSizeCm2: 400, thicknessCm: t, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    expect(make(30).thicknessFactor).toBeGreaterThan(make(20).thicknessFactor);
    expect(make(20).thicknessFactor).toBeGreaterThan(make(10).thicknessFactor);
  });

  it("inverse square: 2m → ~1/4 dose", () => {
    const make = (d: number) => calcPatientScatter({
      fieldSizeCm2: 400, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: d, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    const ratio = make(1).scatter_uSv_h / make(2).scatter_uSv_h;
    expect(ratio).toBeCloseTo(4, 0);
  });

  it("zero/invalid inputs return zero safely", () => {
    const r = calcPatientScatter({
      fieldSizeCm2: 0, thicknessCm: 20, scatterAngleDeg: 90,
      distFromPatientM: 1, specBins: spec80.bins, entranceDose_uSv_h: 1000,
    });
    expect(r.scatter_uSv_h).toBe(0);
  });
});

// ============================================================
// PHASE 2 — Adaptive Monte Carlo
// ============================================================

describe("Adaptive MC Scatter v7.0", () => {
  const spec80 = makeSpec(80);

  it("radiosity scatter gives plausible fraction", () => {
    const r = calcScatterRadiosity({
      solidAngleFrac: 0.01, distM: 2,
      roomL: 4, roomW: 4, roomH: 2.8,
      wallMat: "concrete", specBins: spec80.bins,
    });
    expect(r.scatterFrac).toBeGreaterThan(0);
    expect(r.scatterFrac).toBeLessThan(0.5);
  });

  it("hybrid scatter runs and returns MC result", () => {
    const r = calcScatterHybrid({
      solidAngleFrac: 0.01, distM: 2,
      roomL: 4, roomW: 4, roomH: 2.8,
      wallMat: "concrete", specBins: spec80.bins,
    });
    expect(r.scatterFrac).toBeGreaterThan(0);
    expect(r.mcResult).toBeDefined();
    if (r.mcResult) {
      expect(r.mcResult.nPhotonsSimulated).toBeGreaterThanOrEqual(500);
      expect(["excellent", "good", "marginal", "poor"]).toContain(r.mcResult.convergenceQuality);
    }
  });

  it("MC adapts for challenging scenario (large room, low energy)", () => {
    const spec40 = makeSpec(40);
    const r = calcScatterHybrid({
      solidAngleFrac: 0.02, distM: 3,
      roomL: 6, roomW: 6, roomH: 3,
      wallMat: "concrete", specBins: spec40.bins,
    });
    expect(r.scatterFrac).toBeGreaterThan(0);
    if (r.mcResult) {
      expect(r.mcResult.nPhotonsSimulated).toBeLessThanOrEqual(20000);
    }
  });

  it("mcEnabled=false falls back to radiosity", () => {
    const r = calcScatterHybrid({
      solidAngleFrac: 0.01, distM: 2,
      roomL: 4, roomW: 4, roomH: 2.8,
      wallMat: "concrete", specBins: spec80.bins,
      mcEnabled: false,
    });
    expect(r.method).toBe("radiosity");
    expect(r.mcResult).toBeUndefined();
  });

  it("smaller room → more scatter (walls closer)", () => {
    const big = calcScatterHybrid({
      solidAngleFrac: 0.01, distM: 1.5,
      roomL: 5, roomW: 5, roomH: 3,
      wallMat: "concrete", specBins: spec80.bins,
    });
    const small = calcScatterHybrid({
      solidAngleFrac: 0.01, distM: 1.5,
      roomL: 2.5, roomW: 2.5, roomH: 2.5,
      wallMat: "concrete", specBins: spec80.bins,
    });
    expect(small.scatterFrac).toBeGreaterThan(big.scatterFrac);
  });
});

// ============================================================
// PHASE 2 — MC Engine Unit Tests
// ============================================================

import { runMCScatter, DEFAULT_MC_CONFIG, initRunningStats, runMCBatch } from "./mc-scatter";

describe("MC Engine internals", () => {
  const spec80 = makeSpec(80);
  const room = {
    L: 4, W: 4, H: 2.8,
    sourcePos: [2, 2, 1] as [number, number, number],
    detectorPos: [3.5, 2, 1] as [number, number, number],
    detectorRadius: 0.1,
    wallMaterial: "concrete",
  };

  it("DEFAULT_MC_CONFIG has adaptive fields", () => {
    expect(DEFAULT_MC_CONFIG.maxPhotons).toBe(20000);
    expect(DEFAULT_MC_CONFIG.minPhotons).toBe(500);
    expect(DEFAULT_MC_CONFIG.convergenceTarget).toBe(0.03);
    expect(DEFAULT_MC_CONFIG.splittingThreshold).toBe(3.0);
    expect(DEFAULT_MC_CONFIG.nStrataBins).toBe(10);
  });

  it("runMCScatter returns valid result with convergenceQuality", () => {
    const r = runMCScatter(spec80.bins, 0.01, room);
    expect(r.scatterFrac).toBeGreaterThanOrEqual(0);
    expect(r.nPhotonsSimulated).toBeGreaterThan(0);
    expect(r.convergenceQuality).toBeDefined();
    expect(r.elapsedMs).toBeGreaterThan(0);
  });

  it("legacy config compat: nPhotons/batchSize still work", () => {
    const r = runMCScatter(spec80.bins, 0.01, room, {
      nPhotons: 1000,
      batchSize: 200,
    } as any);
    expect(r.nPhotonsSimulated).toBeLessThanOrEqual(1000);
    expect(r.nPhotonsSimulated).toBeGreaterThan(0);
  });

  it("runMCBatch accumulates Welford stats correctly", () => {
    let stats = initRunningStats();
    const r1 = runMCBatch(spec80.bins, 0.01, room, DEFAULT_MC_CONFIG, stats, 100);
    expect(r1.stats.n).toBe(100);
    expect(r1.batchMean).toBeDefined();
    const r2 = runMCBatch(spec80.bins, 0.01, room, DEFAULT_MC_CONFIG, r1.stats, 100);
    expect(r2.stats.n).toBe(200);
  });
});

// ============================================================
// PHASE 3 — Composite Leakage Geometry
// ============================================================

describe("Leakage Map v7.0", () => {
  const baseInput = {
    kVpPeak: 80, mA: 1, gen: GEN, target: TARGET, anode: ANODE, filtMmAl: FILT,
    housingMat: "lead", housingThickMm: 2, junctionQuality: "good",
  };

  it("legacy cylindrical model produces valid results", () => {
    const r = calcLeakageMap(baseInput);
    expect(r.points.length).toBeGreaterThan(0);
    expect(r.maxLeakage_mR_h).toBeGreaterThan(0);
    expect(r.avgLeakage_mR_h).toBeGreaterThan(0);
    expect(r.limit_mR_h).toBe(100);
    expect(r.anodeEndAvg_mR_h).toBeGreaterThan(0);
    expect(r.cathodeEndAvg_mR_h).toBeGreaterThan(0);
  });

  it("TUBE_PRESETS has all expected keys", () => {
    expect(TUBE_PRESETS.diagnostic_rotating).toBeDefined();
    expect(TUBE_PRESETS.dental).toBeDefined();
    expect(TUBE_PRESETS.mammography).toBeDefined();
    expect(TUBE_PRESETS.diy_mot).toBeDefined();
  });

  it("diagnostic preset has correct structure", () => {
    const p = TUBE_PRESETS.diagnostic_rotating;
    expect(p.totalLengthMm).toBe(450);
    expect(p.segments.length).toBe(4);
    expect(p.windows.length).toBe(1);
    expect(p.windows[0].material).toBe("beryllium");
    expect(p.junctions.length).toBe(4);
    expect(p.segments[0].axialStartMm).toBe(0);
    expect(p.segments[p.segments.length - 1].axialEndMm).toBe(450);
  });

  it("composite model runs with diagnostic preset", () => {
    const r = calcLeakageMap({ ...baseInput, tubeGeometry: TUBE_PRESETS.diagnostic_rotating });
    expect(r.points.length).toBeGreaterThan(0);
    expect(r.maxLeakage_mR_h).toBeGreaterThan(0);
  });

  it("Be window leaks more than steel+lead wall", () => {
    const r = calcLeakageMap({ ...baseInput, tubeGeometry: TUBE_PRESETS.diagnostic_rotating });
    // Window at theta≈80, phi=90. Find nearby points.
    const windowPts = r.points.filter(p =>
      Math.abs(p.thetaDeg - 80) <= 15 && Math.abs(p.phiDeg - 90) <= 15);
    // Wall opposite side (phi=270, same theta range)
    const wallPts = r.points.filter(p =>
      Math.abs(p.thetaDeg - 90) <= 15 && Math.abs(p.phiDeg - 270) <= 15);
    expect(windowPts.length).toBeGreaterThan(0);
    expect(wallPts.length).toBeGreaterThan(0);
    const avgWindow = windowPts.reduce((s, p) => s + p.leakage_mR_h, 0) / windowPts.length;
    const avgWall = wallPts.reduce((s, p) => s + p.leakage_mR_h, 0) / wallPts.length;
    expect(avgWindow).toBeGreaterThan(avgWall * 2);
  });

  it("DIY/MOT has more hotspots or higher median than diagnostic (excluding Be window)", () => {
    const diag = calcLeakageMap({ ...baseInput, tubeGeometry: TUBE_PRESETS.diagnostic_rotating });
    const diy = calcLeakageMap({ ...baseInput, tubeGeometry: TUBE_PRESETS.diy_mot });
    // Exclude Be window region from diagnostic (it inflates the average)
    const diagWall = diag.points.filter(p =>
      !(Math.abs(p.thetaDeg - 80) <= 15 && Math.abs(p.phiDeg - 90) <= 15));
    const diagWallAvg = diagWall.reduce((s, p) => s + p.leakage_mR_h, 0) / diagWall.length;
    // DIY (no lead liner, poor junctions) should leak more than diagnostic walls
    expect(diy.avgLeakage_mR_h).toBeGreaterThan(diagWallAvg);
  });

  it("all presets produce valid finite results", () => {
    for (const [, preset] of Object.entries(TUBE_PRESETS)) {
      const r = calcLeakageMap({ ...baseInput, tubeGeometry: preset });
      expect(r.points.length).toBeGreaterThan(0);
      expect(Number.isFinite(r.maxLeakage_mR_h)).toBe(true);
      expect(Number.isFinite(r.avgLeakage_mR_h)).toBe(true);
      expect(r.maxLeakage_mR_h).toBeGreaterThanOrEqual(0);
    }
  });

  it("anode end > cathode end (heel effect)", () => {
    const r = calcLeakageMap(baseInput);
    expect(r.anodeEndAvg_mR_h).toBeGreaterThan(r.cathodeEndAvg_mR_h);
  });

  it("thicker housing → less leakage", () => {
    const thin = calcLeakageMap({ ...baseInput, housingThickMm: 1 });
    const thick = calcLeakageMap({ ...baseInput, housingThickMm: 4 });
    expect(thin.avgLeakage_mR_h).toBeGreaterThan(thick.avgLeakage_mR_h);
  });

  it("higher kVp → more leakage", () => {
    const low = calcLeakageMap({ ...baseInput, kVpPeak: 60 });
    const high = calcLeakageMap({ ...baseInput, kVpPeak: 120 });
    expect(high.avgLeakage_mR_h).toBeGreaterThan(low.avgLeakage_mR_h);
  });
});

// ============================================================
// NUMERICAL SAFETY
// ============================================================

describe("Numerical safety", () => {
  it("no NaN/Infinity in calcOutputV3 across kVp range", () => {
    for (const kVp of [30, 40, 50, 60, 70, 80, 90, 100, 120, 150]) {
      const o = calcOutputV3({ kVpPeak: kVp, mA: 1, gen: GEN, target: TARGET, anode: ANODE, filtMmAl: FILT });
      expect(Number.isFinite(o.mR_h_1m)).toBe(true);
      expect(Number.isFinite(o.uSv_h_1m)).toBe(true);
      expect(o.mR_h_1m).toBeGreaterThan(0);
    }
  });

  it("no NaN/Infinity in patient scatter across angle range", () => {
    const spec = makeSpec(80);
    for (const angle of [0, 30, 60, 90, 120, 150, 180]) {
      const r = calcPatientScatter({
        fieldSizeCm2: 400, thicknessCm: 20, scatterAngleDeg: angle,
        distFromPatientM: 1, specBins: spec.bins, entranceDose_uSv_h: 1000,
      });
      expect(Number.isFinite(r.scatter_uSv_h)).toBe(true);
      expect(Number.isFinite(r.spr)).toBe(true);
      expect(Number.isFinite(r.angularFactor)).toBe(true);
      expect(Number.isFinite(r.exitSpectrumMeanE)).toBe(true);
    }
  });

  it("no NaN/Infinity in leakage map with extreme params", () => {
    const r = calcLeakageMap({
      kVpPeak: 150, mA: 10, gen: GEN, target: TARGET, anode: "7" as any, filtMmAl: 0,
      housingMat: "steel", housingThickMm: 0.5, junctionQuality: "poor",
    });
    for (const p of r.points) {
      expect(Number.isFinite(p.leakage_mR_h)).toBe(true);
      expect(Number.isFinite(p.leakage_uSv_h)).toBe(true);
    }
  });

  it("kleinNishinaDifferential is finite for all valid inputs", () => {
    for (const E of [5, 20, 50, 100, 150]) {
      for (const theta of [0, 45, 90, 135, 180]) {
        const v = kleinNishinaDifferential(E, theta);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
      }
    }
  });
});
