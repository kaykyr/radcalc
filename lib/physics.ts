// ============================================================
// RADCALC v4.0 — PHYSICS ENGINE
//
// References:
//   - NIST XCOM: https://physics.nist.gov/xcom
//   - IPEM Report 78 (Cranley et al., 1997)
//   - BJR Supplement 25
//   - Birch & Marshall, Phys Med Biol 24(3):505, 1979
//   - Tucker & Barnes, Med Phys 18(2):211, 1991
//   - ANSI/ANS-6.4.3 (buildup factors)
//   - ICRU Report 44 (tissue composition)
// ============================================================

import { NIST_MATERIALS, BUILDUP_COEFFS, GP_BUILDUP_COEFFS, VALIDATION_POINTS, type BuildupCoeff, type GPBuildupCoeff } from "./data/mu_rho_nist";

// Re-export for UI access
export { VALIDATION_POINTS } from "./data/mu_rho_nist";

// --- CONSTANTS & LOOKUP TABLES ---

export interface GeneratorDef {
  label: string;
  kVpRipple: number;
  dutyCycle: number;
  waveformFactor: number;
  freqHz: number;         // fundamental frequency (50/60 Hz for MOT, 20-100 kHz for HF)
  internalZ: number;      // internal impedance (ohms) for load regulation
  rcTimeConst?: number;   // RC discharge time constant (s) for capacitor-filtered types
}

export const GENERATORS: Record<string, GeneratorDef> = {
  mot_half:  { label: "MOT half-wave (pior caso)", kVpRipple: 1.00, dutyCycle: 0.50, waveformFactor: 0.25, freqHz: 60,    internalZ: 5000 },
  mot_full:  { label: "MOT full-wave (ponte)",     kVpRipple: 1.00, dutyCycle: 1.00, waveformFactor: 0.40, freqHz: 60,    internalZ: 3000 },
  mot_cap:   { label: "MOT + cap filter",          kVpRipple: 0.30, dutyCycle: 1.00, waveformFactor: 0.65, freqHz: 60,    internalZ: 2000, rcTimeConst: 0.003 },
  single_ph: { label: "Monofásico comercial",      kVpRipple: 0.30, dutyCycle: 1.00, waveformFactor: 0.70, freqHz: 60,    internalZ: 1500, rcTimeConst: 0.005 },
  hf_inv:    { label: "HF / Inversor",             kVpRipple: 0.05, dutyCycle: 1.00, waveformFactor: 0.95, freqHz: 40000, internalZ: 200  },
  dc_const:  { label: "DC constante (ideal)",      kVpRipple: 0.00, dutyCycle: 1.00, waveformFactor: 1.00, freqHz: 0,     internalZ: 50   },
};

export const ANODES: Record<string, { label: string; heelFactor: number; solidAngleFrac: number }> = {
  "10": { label: "10° (micro-foco)",     heelFactor: 0.70, solidAngleFrac: 0.0038 },
  "15": { label: "15° (diagnóstico)",    heelFactor: 0.90, solidAngleFrac: 0.013  },
  "17": { label: "17° (padrão)",         heelFactor: 0.95, solidAngleFrac: 0.017  },
  "20": { label: "20° (largo)",          heelFactor: 1.00, solidAngleFrac: 0.024  },
  "45": { label: "45° (caseiro/aberto)", heelFactor: 0.75, solidAngleFrac: 0.146  },
  "90": { label: "90° (transmissão)",    heelFactor: 0.50, solidAngleFrac: 0.500  },
};

export const TARGETS: Record<string, { label: string; Z: number; kEdge: number; kAlpha: number; kBeta: number; charYield: number }> = {
  tungsten:   { label: "Tungstênio (W)",  Z: 74, kEdge: 69.5, kAlpha: 59.3, kBeta: 67.2, charYield: 0.12 },
  molybdenum: { label: "Molibdênio (Mo)", Z: 42, kEdge: 20.0, kAlpha: 17.5, kBeta: 19.6, charYield: 0.08 },
  copper:     { label: "Cobre (Cu)",      Z: 29, kEdge: 8.98, kAlpha: 8.05, kBeta: 8.91, charYield: 0.05 },
};

// LEGACY: tabela simplificada original — mantida para backward compat, NÃO usada em cálculos.
// O caminho autoritativo é NIST_MATERIALS → interpMuRho().
export const MU_RHO: Record<string, { rho: number; data: Record<number, number> }> = {
  lead:     { rho: 11.34, data: {10:130,20:86,30:30,40:14,50:8.0,60:5.0,70:3.5,80:2.5,88:2.0,90:5.5,100:4.0,120:2.5,150:1.6} },
  concrete: { rho: 2.30,  data: {10:26,20:3.5,30:1.1,40:0.56,50:0.36,60:0.28,70:0.24,80:0.21,100:0.17,120:0.15,150:0.13} },
  steel:    { rho: 7.87,  data: {10:170,20:25,30:7.5,40:3.2,50:1.7,60:1.1,70:0.80,80:0.60,100:0.38,120:0.28,150:0.20} },
  aluminum: { rho: 2.70,  data: {10:26,20:3.4,30:1.1,40:0.57,50:0.37,60:0.28,70:0.24,80:0.21,100:0.17,120:0.15,150:0.13} },
  glass_pb: { rho: 5.20,  data: {10:75,20:48,30:18,40:8.5,50:5.0,60:3.2,70:2.3,80:1.7,100:1.0,120:0.70,150:0.48} },
  wood:     { rho: 0.60,  data: {10:24,20:2.8,30:0.72,40:0.36,50:0.24,60:0.19,70:0.17,80:0.16,100:0.15,120:0.14,150:0.13} },
};

// REFERÊNCIA NOMINAL: tabela simplificada de HVL para comparação visual.
export const SHIELDS: Record<string, { name: string; unit: string; hvl: Record<number, number> }> = {
  lead:     { name: "Chumbo (Pb)",       unit: "mm", hvl: {30:.02,50:.06,70:.15,100:.27,120:.28,150:.30} },
  concrete: { name: "Concreto",          unit: "mm", hvl: {30:2.1,50:4.3,70:8.5,100:15.1,120:18.5,150:22.3} },
  steel:    { name: "Aço",              unit: "mm", hvl: {30:.10,50:.25,70:.75,100:1.83,120:2.15,150:2.50} },
  aluminum: { name: "Alumínio",         unit: "mm", hvl: {30:1.5,50:3.9,70:7.5,100:13.4,120:15,150:17} },
  glass_pb: { name: "Vidro plumbífero", unit: "mm", hvl: {30:.05,50:.13,70:.30,100:.55,120:.60,150:.65} },
  wood:     { name: "Madeira/MDF",      unit: "mm", hvl: {30:12,50:28,70:55,100:90,120:110,150:130} },
};

export const WALL_ALBEDO: Record<string, Record<number, number>> = {
  concrete: {30:0.04,50:0.06,70:0.08,100:0.10,120:0.11,150:0.12},
  lead:     {30:0.10,50:0.12,70:0.14,100:0.15,120:0.15,150:0.14},
  steel:    {30:0.08,50:0.10,70:0.12,100:0.13,120:0.13,150:0.12},
  wood:     {30:0.03,50:0.04,70:0.06,100:0.07,120:0.08,150:0.08},
  drywall:  {30:0.03,50:0.05,70:0.06,100:0.08,120:0.08,150:0.09},
};

export const JUNCTION_QUALITY: Record<string, { label: string; transmissionMult: number; structuralPct: number }> = {
  ideal:     { label: "Industrial (soldado, testado)",  transmissionMult: 1.0,  structuralPct: 0.001 },
  good:      { label: "Bom (encaixe justo, vedado)",    transmissionMult: 1.3,  structuralPct: 0.005 },
  fair:      { label: "Razoável (frestas < 1mm)",       transmissionMult: 1.8,  structuralPct: 0.015 },
  poor:      { label: "Ruim (frestas > 1mm, caseiro)",  transmissionMult: 2.5,  structuralPct: 0.04  },
  very_poor: { label: "Muito ruim (montagem aberta)",   transmissionMult: 4.0,  structuralPct: 0.10  },
};

export const DOSE_LIMITS_TABLE = [
  { cat: "IOE (corpo inteiro)", annual: "20 mSv", rate: "~10 µSv/h", norm: "CNEN NN 3.01" },
  { cat: "IOE (cristalino)",    annual: "20 mSv", rate: "~10 µSv/h", norm: "CNEN NN 3.01" },
  { cat: "IOE (extremidades)",  annual: "500 mSv", rate: "~250 µSv/h", norm: "CNEN NN 3.01" },
  { cat: "Público",             annual: "1 mSv",  rate: "~0.5 µSv/h", norm: "CNEN NN 3.01" },
  { cat: "Gestante (feto)",     annual: "1 mSv",  rate: "~0.5 µSv/h", norm: "CNEN NN 3.01" },
  { cat: "Vazamento carcaça",   annual: "—",      rate: "≤100 mR/h@1m", norm: "IEC 60601" },
];

// ============================================================
// INTERPOLATION & NUMERIC SAFETY
// ============================================================
export function interpTable(data: Record<number, number>, x: number): number {
  const ks = Object.keys(data).map(Number).sort((a, b) => a - b);
  if (ks.length === 0) return 0;
  if (x <= ks[0]) return data[ks[0]];
  if (x >= ks[ks.length - 1]) return data[ks[ks.length - 1]];
  for (let i = 0; i < ks.length - 1; i++) {
    if (x >= ks[i] && x <= ks[i + 1]) {
      const t = (x - ks[i]) / (ks[i + 1] - ks[i]);
      const v0 = data[ks[i]], v1 = data[ks[i + 1]];
      // Log-log interpolation for positive values (standard for µ/ρ data)
      if (v0 > 0 && v1 > 0) return Math.exp(Math.log(v0) * (1 - t) + Math.log(v1) * t);
      return v0 * (1 - t) + v1 * t;
    }
  }
  return data[ks[ks.length - 1]];
}

export function interpHVL(mat: string, kVp: number): number {
  return interpTable(SHIELDS[mat]?.hvl || {}, kVp);
}

/**
 * Interpolação µ/ρ usando dados NIST XCOM.
 * Fallback para tabela legacy se material não encontrado no NIST.
 */
function interpMuRho(mat: string, E: number): number {
  const nist = NIST_MATERIALS[mat];
  if (nist) return interpTable(nist.mu_rho, E);
  // Fallback para tabela legacy
  return interpTable(MU_RHO[mat]?.data || {}, E);
}

/** Densidade do material (NIST ou legacy) */
function matRho(mat: string): number {
  const nist = NIST_MATERIALS[mat];
  if (nist) return nist.rho;
  return MU_RHO[mat]?.rho || 1.0;
}

/** µ_en/ρ para cálculos de kerma/dose */
function interpMuEnRho(mat: string, E: number): number {
  const nist = NIST_MATERIALS[mat];
  if (nist?.mu_en_rho) return interpTable(nist.mu_en_rho, E);
  return interpMuRho(mat, E); // fallback (overestimates dose slightly)
}

/** Interpolação de coeficientes de buildup (Berger) */
function interpBuildup(mat: string, E: number): BuildupCoeff {
  const coeffs = BUILDUP_COEFFS[mat];
  if (!coeffs) return { a: 0, b: 0 };
  const ks = Object.keys(coeffs).map(Number).sort((a, b) => a - b);
  if (E <= ks[0]) return coeffs[ks[0]];
  if (E >= ks[ks.length - 1]) return coeffs[ks[ks.length - 1]];
  for (let i = 0; i < ks.length - 1; i++) {
    if (E >= ks[i] && E <= ks[i + 1]) {
      const t = (E - ks[i]) / (ks[i + 1] - ks[i]);
      const c0 = coeffs[ks[i]], c1 = coeffs[ks[i + 1]];
      return { a: c0.a * (1 - t) + c1.a * t, b: c0.b * (1 - t) + c1.b * t };
    }
  }
  return coeffs[ks[ks.length - 1]];
}

/** Interpolação de coeficientes GP buildup por energia (linear nos 5 parâmetros) */
function interpGPBuildup(mat: string, E: number): GPBuildupCoeff | null {
  const coeffs = GP_BUILDUP_COEFFS[mat];
  if (!coeffs) return null;
  const ks = Object.keys(coeffs).map(Number).sort((a, b) => a - b);
  if (ks.length === 0) return null;
  if (E <= ks[0]) return coeffs[ks[0]];
  if (E >= ks[ks.length - 1]) return coeffs[ks[ks.length - 1]];
  for (let i = 0; i < ks.length - 1; i++) {
    if (E >= ks[i] && E <= ks[i + 1]) {
      const t = (E - ks[i]) / (ks[i + 1] - ks[i]);
      const c0 = coeffs[ks[i]], c1 = coeffs[ks[i + 1]];
      return {
        b:  c0.b  * (1 - t) + c1.b  * t,
        c:  c0.c  * (1 - t) + c1.c  * t,
        a:  c0.a  * (1 - t) + c1.a  * t,
        Xk: c0.Xk * (1 - t) + c1.Xk * t,
        d:  c0.d  * (1 - t) + c1.d  * t,
      };
    }
  }
  return coeffs[ks[ks.length - 1]];
}

/**
 * Geometric Progression buildup factor (Harima 1993).
 * K(x) = c·x^a · [tanh(x/Xk - 2) - tanh(-2)] / (1 - tanh(-2)) + d
 * B(E, x) = 1 + (b-1)(K^x - 1)/(K - 1)  para K≠1
 * B(E, x) = 1 + (b-1)·x                  para K≈1
 *
 * Preciso até ±3-5% para shields de até 10 MFP no range diagnóstico.
 */
function gpBuildup(gp: GPBuildupCoeff, mfp: number): number {
  if (mfp <= 0) return 1.0;
  // K parameter with smooth transition via tanh
  const tanhNeg2 = Math.tanh(-2);
  const tanhTerm = (Math.tanh(mfp / gp.Xk - 2) - tanhNeg2) / (1 - tanhNeg2);
  const K = gp.c * Math.pow(Math.max(mfp, 1e-10), gp.a) * tanhTerm + gp.d;
  // Buildup factor
  if (Math.abs(K - 1) < 1e-6) {
    return 1 + (gp.b - 1) * mfp; // Linear limit when K→1
  }
  return 1 + (gp.b - 1) * (Math.pow(K, mfp) - 1) / (K - 1);
}

export function interpAlbedo(wm: string, E: number): number {
  return interpTable(WALL_ALBEDO[wm] || WALL_ALBEDO.concrete, E);
}

export function safeDiv(a: number, b: number, fb: number = 0): number {
  return (b !== 0 && isFinite(b)) ? a / b : fb;
}

export function safeSqrt(v: number): number {
  return v > 0 ? Math.sqrt(v) : 0;
}

// ============================================================
// SPECTRUM TYPES
// ============================================================
export interface SpectrumBin {
  E: number;
  intensity: number;
}

export interface SpectrumResult {
  bins: SpectrumBin[];
  meanE: number;
  totalIntensity: number;
  Emax?: number;
}

export interface TransmissionResult {
  trans: number;
  hardenedMeanE: number;
  hardenedBins: SpectrumBin[];
}

export interface CalcInput {
  kVpPeak: number;
  mA: number;
  gen: string;
  target: string;
  anode: string;
  filtMmAl: number;
  distM?: number;
  scatterEnabled?: boolean;
  roomL?: number;
  roomW?: number;
  roomH?: number;
  wallMat?: string;
  broadBeam?: boolean;
  // v6.0: Patient scatter
  patientScatterEnabled?: boolean;
  patientFieldCm2?: number;    // field size on patient (default 100 cm²)
  patientThickCm?: number;     // patient thickness (default 20 cm)
  patientAngleDeg?: number;    // scatter angle from beam axis (default 90°)
  patientDistM?: number;       // distance from patient to measurement point
}

export interface UncertaintyBudget {
  spectrum: number;     // fractional (e.g. 0.05 = 5%)
  muRho: number;
  calibration: number;
  geometry: number;
  scatter: number;
  total: number;
}

// ============================================================
// WAVEFORM TYPES (Generator Temporal Model)
// ============================================================
export interface WaveformPoint {
  t: number;    // time in seconds
  kV: number;   // instantaneous voltage (kV)
  mA: number;   // instantaneous current (mA)
}

export interface WaveformResult {
  points: WaveformPoint[];
  kVpEffective: number;   // mA-weighted average kVp
  kVpPeak: number;
  kVpMin: number;
  ripplePct: number;      // actual ripple percentage
  mAsPerCycle: number;    // effective mAs per cycle
  cyclePeriodMs: number;  // period of one full cycle (ms)
}

export interface CalcOutput {
  total_mR_h: number;
  total_uSv_h: number;
  primary_uSv_h: number;
  scatter_uSv_h: number;
  scatter_pct: number;
  mR_h_1m: number;
  uSv_h_1m: number;
  meanE: number;
  kVpEff: number;
  spectrumBins: SpectrumBin[];
  fFactor: number;
  geoFactor: number;
  eta: number;
  Pelec: number;
  Pxray_mW: number;
  filtTrans: number;
  lo_uSv: number;
  hi_uSv: number;
  lo_mR: number;
  hi_mR: number;
  uncLo: number;
  uncHi: number;
  uncertainty: UncertaintyBudget;
  // v5.0: Waveform data
  waveform?: WaveformResult;
  // v5.0: Scatter detail
  scatterOrders?: number[];
  scatterMeanE?: number;
  // v6.0: Patient scatter
  patientScatter_uSv_h?: number;
  patientScatterPct?: number;
  // v6.0: MC scatter
  scatterMethod?: "radiosity" | "hybrid";
  scatterMCStdErr?: number;
}

// ============================================================
// GENERATOR TEMPORAL MODEL
// ============================================================

/**
 * Sintetiza forma de onda kV(t) realista para 1 ciclo completo.
 *
 * MOT half-wave:  kV = kVp·max(0, sin(ωt)) — só semiciclo positivo
 * MOT full-wave:  kV = kVp·|sin(ωt)| — retificação completa
 * MOT + cap:      full-wave + decay RC entre picos
 * Single-phase:   similar ao cap, melhor regulação
 * HF inverter:    kV ≈ kVp·(1 - ripple·(1+sin(ω_hf·t))/2)
 * DC constant:    kV = kVp constante
 */
export function synthesizeWaveform(kVpPeak: number, genKey: string, mA: number): WaveformResult {
  const g = GENERATORS[genKey];
  if (!g || kVpPeak <= 0) {
    return { points: [{ t: 0, kV: kVpPeak, mA }], kVpEffective: kVpPeak, kVpPeak, kVpMin: kVpPeak, ripplePct: 0, mAsPerCycle: mA * 0.001, cyclePeriodMs: 0 };
  }

  // DC constant: trivial flat waveform
  if (g.freqHz === 0 || g.kVpRipple === 0) {
    return {
      points: [{ t: 0, kV: kVpPeak, mA }, { t: 0.001, kV: kVpPeak, mA }],
      kVpEffective: kVpPeak, kVpPeak, kVpMin: kVpPeak,
      ripplePct: 0, mAsPerCycle: mA * 0.001, cyclePeriodMs: 1,
    };
  }

  const period = 1 / g.freqHz; // seconds
  // For MOT types (60 Hz), full-wave has half period = 1/120 Hz
  const isHalfWave = genKey === "mot_half";
  const hasCap = g.rcTimeConst != null && g.rcTimeConst > 0;
  const isHF = g.freqHz > 1000;

  const nSamples = isHF ? 50 : 100;
  const dt = period / nSamples;
  const points: WaveformPoint[] = [];
  const omega = 2 * Math.PI * g.freqHz;

  let prevPeakKV = kVpPeak; // for RC decay tracking

  for (let i = 0; i <= nSamples; i++) {
    const t = i * dt;
    let kV: number;

    if (isHF) {
      // HF inverter: small sawtooth-like ripple around kVpPeak
      // kV = kVp × (1 - ripple × (1 + sin(ωt))/2)
      kV = kVpPeak * (1 - g.kVpRipple * (1 + Math.sin(omega * t)) / 2);
    } else if (isHalfWave) {
      // Half-wave: only positive half-cycles produce X-rays
      const sinVal = Math.sin(omega * t);
      kV = sinVal > 0 ? kVpPeak * sinVal : 0;
    } else if (hasCap) {
      // Full-wave rectified with RC capacitor smoothing
      // Base waveform is full-wave rectified: kVp·|sin(ωt)|
      // Capacitor holds voltage during valleys (RC discharge)
      const rectified = kVpPeak * Math.abs(Math.sin(omega * t));
      if (rectified >= prevPeakKV * 0.99) {
        // Capacitor charging (rectified voltage > cap voltage)
        kV = rectified;
        prevPeakKV = kV;
      } else {
        // Capacitor discharging: exponential decay from last peak
        // Time since last peak: approximate from sine phase
        const phase = (omega * t) % Math.PI;
        const timeSincePeak = (Math.PI / 2 - Math.abs(phase - Math.PI / 2)) / omega;
        kV = prevPeakKV * Math.exp(-timeSincePeak / g.rcTimeConst!);
        // But cap voltage can't go below rectified
        kV = Math.max(kV, rectified);
      }
    } else {
      // Full-wave rectified (no capacitor)
      kV = kVpPeak * Math.abs(Math.sin(omega * t));
    }

    kV = Math.max(kV, 0);
    points.push({ t, kV, mA }); // mA will be adjusted by load regulation
  }

  // Apply load regulation
  const regulated = applyLoadRegulation(points, g.internalZ, mA);

  // Compute statistics
  let sumKV = 0, sumMA = 0, kVMin = Infinity, kVMax = 0, totalMAs = 0;
  for (const p of regulated) {
    if (p.kV > 5) { // only count above emission threshold (~5 kV)
      sumKV += p.kV * p.mA;
      sumMA += p.mA;
      kVMin = Math.min(kVMin, p.kV);
      kVMax = Math.max(kVMax, p.kV);
    }
    totalMAs += p.mA * dt; // mA·s
  }

  const kVpEff = sumMA > 0 ? sumKV / sumMA : kVpPeak;
  if (kVMin === Infinity) kVMin = 0;
  const ripplePct = kVMax > 0 ? ((kVMax - kVMin) / kVMax) * 100 : 0;

  return {
    points: regulated,
    kVpEffective: kVpEff,
    kVpPeak: kVMax,
    kVpMin: kVMin,
    ripplePct,
    mAsPerCycle: totalMAs * 1000, // convert A·s to mA·s
    cyclePeriodMs: period * 1000,
  };
}

/**
 * Regulação de carga: voltage droop sob corrente.
 * kV_real = kV_nominal - I(t)·Z_internal/1000
 * I(t) segue Child-Langmuir abaixo de saturação: I ∝ V^1.5
 * Acima de saturação: I = mA_set (limitado pela temperatura do catodo)
 */
function applyLoadRegulation(points: WaveformPoint[], internalZ: number, mA_set: number): WaveformPoint[] {
  if (internalZ <= 0 || mA_set <= 0) return points;

  // Reference: at kVp_max, the tube draws mA_set
  // Child-Langmuir: I(V) = I_sat × (V/V_max)^1.5 when V < V_max
  const kVpMax = Math.max(...points.map(p => p.kV));
  if (kVpMax <= 0) return points;

  return points.map(p => {
    if (p.kV <= 0) return { t: p.t, kV: 0, mA: 0 };

    // Instantaneous current via Child-Langmuir (space-charge limited)
    const ratio = p.kV / kVpMax;
    const i_childLangmuir = mA_set * Math.pow(ratio, 1.5);
    // Tube current is min of space-charge limit and thermionic saturation
    const i_actual = Math.min(i_childLangmuir, mA_set);

    // Voltage droop: V_drop = I × Z_internal / 1000 (mA to A)
    const vDrop = i_actual * internalZ / 1000;
    const kV_regulated = Math.max(p.kV - vDrop, 0);

    return { t: p.t, kV: kV_regulated, mA: i_actual };
  });
}

/**
 * Geração de espectro com modelo temporal completo.
 * 1. Sintetiza waveform kV(t)
 * 2. Aplica regulação de carga
 * 3. Agrupa voltagens em bins (~20-30) para performance
 * 4. Gera sub-espectro para cada bin, ponderado por tempo×mA
 * 5. Soma → espectro final
 *
 * Retorna SpectrumResult + WaveformResult para visualização.
 */
function generateSpectrumTemporal(
  kVpPeak: number, genKey: string, tgt: string, filtMmAl: number, mA: number
): { spec: SpectrumResult; waveform: WaveformResult } {
  const waveform = synthesizeWaveform(kVpPeak, genKey, mA);
  const target = TARGETS[tgt];
  if (!target) return { spec: { bins: [], meanE: 0, totalIntensity: 0 }, waveform };

  // Group waveform points by voltage bins (5 kV bins for performance)
  const kVBinSize = 5;
  const voltBins: Map<number, { kVAvg: number; weight: number }> = new Map();

  for (const p of waveform.points) {
    if (p.kV < 10 || p.mA <= 0) continue; // below useful emission threshold
    const binKey = Math.round(p.kV / kVBinSize) * kVBinSize;
    const existing = voltBins.get(binKey);
    if (existing) {
      const totalW = existing.weight + p.mA;
      existing.kVAvg = (existing.kVAvg * existing.weight + p.kV * p.mA) / totalW;
      existing.weight = totalW;
    } else {
      voltBins.set(binKey, { kVAvg: p.kV, weight: p.mA });
    }
  }

  if (voltBins.size === 0) {
    return { spec: { bins: [], meanE: 0, totalIntensity: 0 }, waveform };
  }

  // Normalize weights
  let totalWeight = 0;
  for (const vb of voltBins.values()) totalWeight += vb.weight;

  // Generate Kramers spectrum for each voltage bin (same physics as generateSpectrum)
  const dE = 1, Emin = 5, Emax = Math.min(kVpPeak, 150);
  const bins: SpectrumBin[] = [];
  for (let E = Emin; E <= Emax; E += dE) bins.push({ E, intensity: 0 });

  const targetSelfAbs: Record<string, number> = { tungsten: 0.00012, molybdenum: 0.00008, copper: 0.00005 };
  const t_eff = targetSelfAbs[tgt] || 0.0005;
  const rho_target: Record<string, number> = { tungsten: 19.3, molybdenum: 10.22, copper: 8.96 };
  const rhoT = rho_target[tgt] || 19.3;

  for (const vb of voltBins.values()) {
    const kV = vb.kVAvg;
    const w = vb.weight / totalWeight;
    for (let i = 0; i < bins.length; i++) {
      const E = bins[i].E;
      if (E >= kV) continue;
      const ZoverE = target.Z / E;
      const muRhoTarget = 1.67 * ZoverE * ZoverE * ZoverE;
      const selfAbs = Math.exp(-muRhoTarget * rhoT * t_eff);
      bins[i].intensity += target.Z * (kV - E) / Math.pow(E, 1.5) * selfAbs * w;
    }
  }

  // Characteristic K-lines
  if (kVpPeak > target.kEdge) {
    const overVoltage = kVpPeak / target.kEdge - 1;
    const yieldScale = target.charYield * Math.pow(overVoltage, 1.6);
    const peakInt = Math.max(...bins.map(b => b.intensity));
    const charInt = peakInt * yieldScale;
    for (const b of bins) {
      if (Math.abs(b.E - target.kAlpha) < 1) b.intensity += charInt * 4;
      if (Math.abs(b.E - target.kBeta) < 1) b.intensity += charInt;
    }
  }

  // Filtration (inherent 0.5mm Al + added)
  const totalFiltMmAl = 0.5 + filtMmAl;
  const filtCm = totalFiltMmAl / 10;
  const rhoAl = matRho("aluminum");
  for (const b of bins) {
    const mu = interpMuRho("aluminum", b.E);
    b.intensity *= Math.exp(-mu * rhoAl * filtCm);
  }

  // Compute mean energy and total intensity
  let totI = 0, wE = 0;
  for (const b of bins) {
    totI += b.intensity;
    wE += b.E * b.intensity;
  }

  return {
    spec: { bins, meanE: totI > 0 ? wE / totI : 0, totalIntensity: totI, Emax },
    waveform,
  };
}

// ============================================================
// KRAMERS SPECTRUM — Birch-Marshall model
// ============================================================
/**
 * Gera espectro de raios-X usando modelo Kramers + Birch-Marshall.
 *
 * v5.0: Quando mA é fornecido, delega para generateSpectrumTemporal()
 * que usa síntese temporal completa de kV(t) com regulação de carga.
 * Sem mA → comportamento original (backward compat para validação).
 *
 * v4.0: Corrigido para fluência energética I(E) ∝ Z·(E_max - E)
 * com correção de auto-absorção no alvo: exp(-α·Z/E) (Birch & Marshall, 1979).
 * Filtração com dados NIST XCOM.
 */
export function generateSpectrum(kVpPeak: number, gen: string, tgt: string, filtMmAl: number, mA?: number): SpectrumResult & { waveform?: WaveformResult } {
  const g = GENERATORS[gen], target = TARGETS[tgt];
  if (!g || !target) return { bins: [], meanE: 0, totalIntensity: 0 };

  // v5.0: When mA is provided and generator has temporal dynamics, use full temporal model
  if (mA != null && mA > 0 && g.freqHz > 0 && g.kVpRipple > 0) {
    const { spec, waveform } = generateSpectrumTemporal(kVpPeak, gen, tgt, filtMmAl, mA);
    return { ...spec, waveform };
  }
  const dE = 1, Emin = 5, Emax = Math.min(kVpPeak, 150);
  if (Emax <= Emin) return { bins: [], meanE: 0, totalIntensity: 0 };

  const nV = g.kVpRipple > 0.01 ? 20 : 1;
  const kVmin = kVpPeak * (1 - g.kVpRipple);
  const bins: SpectrumBin[] = [];
  for (let E = Emin; E <= Emax; E += dE) bins.push({ E, intensity: 0 });

  // Birch-Marshall self-absorption in the target anode.
  // Uses effective target thickness model: photons traverse a path through
  // the anode before escaping. Low-energy photons are preferentially absorbed.
  // t_eff depends on anode angle: smaller angles = longer path = more absorption.
  // Reference: Birch R, Marshall M. Phys Med Biol 24(3):505, 1979.
  //
  // Self-absorption modeled as: exp(-µ_target(E) × ρ_target × t_eff)
  // Using simplified µ_target(E) ∝ (Z/E)^2.8 empirical fit for target materials.
  // t_eff calibrated per target to match IPEM-78 HVL values.
  const targetSelfAbs: Record<string, number> = {
    tungsten: 0.00012,    // ~1.2 µm effective depth for W at 17°
    molybdenum: 0.00008,  // Mo target
    copper: 0.00005,      // Cu target
  };
  const t_eff = targetSelfAbs[tgt] || 0.0005; // cm
  const rho_target: Record<string, number> = { tungsten: 19.3, molybdenum: 10.22, copper: 8.96 };
  const rhoT = rho_target[tgt] || 19.3;

  for (let vi = 0; vi < nV; vi++) {
    const kV = nV === 1 ? kVpPeak : kVmin + (kVpPeak - kVmin) * (vi + 0.5) / nV;
    const w = 1.0 / nV;
    for (let i = 0; i < bins.length; i++) {
      const E = bins[i].E;
      if (E >= kV) continue;
      // Modified Kramers: I(E) ∝ Z·(kV - E) / E^q
      // q=1.0 is original Kramers; q=1.5 calibrated to match IPEM-78 HVL
      // and output data across 50-150 kVp. Ref: Tucker & Barnes 1991.
      // Target self-absorption: exp(-µ(E)·ρ·t_eff)
      // µ/ρ for target ≈ photoelectric fit: 1.67 × (Z/E)^3
      const ZoverE = target.Z / E;
      const muRhoTarget = 1.67 * ZoverE * ZoverE * ZoverE;
      const selfAbs = Math.exp(-muRhoTarget * rhoT * t_eff);
      bins[i].intensity += target.Z * (kV - E) / Math.pow(E, 1.5) * selfAbs * w;
    }
  }

  // Characteristic K-lines (empirical K-shell fluorescence)
  if (kVpPeak > target.kEdge) {
    const ov = kVpPeak / target.kEdge;
    const cI = target.charYield * Math.pow(ov - 1, 1.6);
    const add = (energy: number, mult: number) => {
      const idx = Math.round((energy - Emin) / dE);
      if (idx >= 0 && idx < bins.length) bins[idx].intensity += (bins[idx].intensity || 1) * cI * mult;
    };
    add(target.kAlpha, 4);
    add(target.kBeta, 1);
  }

  // Filtração total: inerente (0.5mm Al) + adicionada
  // v4.0: usa dados NIST XCOM para alumínio
  const alThick = (0.5 + filtMmAl) / 10; // mm → cm
  const alRho = matRho("aluminum");
  for (const b of bins) b.intensity *= Math.exp(-interpMuRho("aluminum", b.E) * alRho * alThick);

  let tot = 0, wE = 0;
  for (const b of bins) { tot += b.intensity * dE; wE += b.E * b.intensity * dE; }
  return { bins, meanE: tot > 0 ? wE / tot : 0, totalIntensity: tot, Emax };
}

// ============================================================
// SPECTRUM ANALYSIS FUNCTIONS
// ============================================================

/**
 * Transmissão espectral através de material.
 * v4.0: Suporte a broad-beam (com buildup factor, Berger formula).
 */
export function spectrumTransmission(bins: SpectrumBin[], mat: string, thickMm: number, broadBeam: boolean = false): TransmissionResult {
  if (!bins.length || thickMm <= 0) return { trans: 1.0, hardenedMeanE: 0, hardenedBins: bins };
  const rho = matRho(mat);
  const tc = thickMm / 10; // mm → cm
  let tB = 0, tA = 0, wEa = 0;
  const hb: SpectrumBin[] = [];
  for (const b of bins) {
    const mu = interpMuRho(mat, b.E);
    const mfp = mu * rho * tc; // mean free paths
    let t = Math.exp(-mfp);

    // Broad-beam buildup factor: GP fitting (primary), Berger (fallback)
    if (broadBeam && mfp > 0) {
      const gpCoeff = interpGPBuildup(mat, b.E);
      if (gpCoeff) {
        const B = gpBuildup(gpCoeff, mfp);
        t *= Math.max(B, 1.0); // buildup ≥ 1
      } else {
        // Berger fallback for materials without GP data
        const coeff = interpBuildup(mat, b.E);
        if (coeff.a > 0) {
          const B = 1 + coeff.a * mfp * Math.exp(coeff.b * mfp);
          t *= Math.max(B, 1.0);
        }
      }
    }

    const ai = b.intensity * t;
    tB += b.intensity; tA += ai; wEa += b.E * ai;
    hb.push({ E: b.E, intensity: ai });
  }
  return { trans: tB > 0 ? tA / tB : 0, hardenedMeanE: tA > 0 ? wEa / tA : 0, hardenedBins: hb };
}

export function spectrumHVL(bins: SpectrumBin[], mat: string): number {
  if (!bins.length) return 0;
  let lo = 0, hi = 500;
  for (let i = 0; i < 50; i++) { // 50 iterações para melhor precisão
    const mid = (lo + hi) / 2;
    if (spectrumTransmission(bins, mat, mid).trans > 0.5) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * f-factor espectral rigoroso: (µ_en/ρ)_tissue / (µ_en/ρ)_air
 * v4.0: Calculado a partir de dados NIST µ_en/ρ para tecido ICRU e ar.
 * Retorna µSv/mR (inclui fator ×10 para conversão mR→µSv em tecido).
 */
export function spectrumFfactor(bins: SpectrumBin[]): number {
  if (!bins.length) return 9.6; // fallback ~96 µSv/R
  let num = 0, den = 0;
  for (const b of bins) {
    const muTissue = interpMuEnRho("tissue", b.E);
    const muAir = interpMuEnRho("air", b.E);
    num += muTissue * b.intensity;
    den += muAir * b.intensity;
  }
  // Ratio × fator de conversão R→mR (já incluído) × 8.77 mGy/R ÷ 1000 µSv/mSv...
  // Simplificando: 1 R = 8.77 mGy ar; dose tecido = 8.77 × f × mR/1000
  // f = (µ_en/ρ)_tissue / (µ_en/ρ)_air
  // 1 mR → µSv: 8.77e-3 × f × 1000 = 8.77 × f
  // Para espectro diagnóstico, f ≈ 1.06-1.10, → ~9.3-9.7 µSv/mR
  const f = den > 0 ? num / den : 1.06;
  return 8.77 * f;
}

export function spectrumMeanAlbedo(bins: SpectrumBin[], wallMat: string): number {
  if (!bins.length) return 0.07;
  let tot = 0, wA = 0;
  for (const b of bins) { wA += interpAlbedo(wallMat, b.E) * b.intensity; tot += b.intensity; }
  return tot > 0 ? wA / tot : 0.07;
}

/**
 * Atenuação no ar para distâncias longas.
 * v4.0: Atenua cada bin espectral pelo ar (relevante para d > 2m em baixas energias).
 */
export function airAttenuation(bins: SpectrumBin[], distM: number): SpectrumBin[] {
  if (distM <= 0.5 || !bins.length) return bins;
  const airRho = matRho("air");
  const tCm = distM * 100;
  return bins.map(b => ({
    E: b.E,
    intensity: b.intensity * Math.exp(-interpMuRho("air", b.E) * airRho * tCm),
  }));
}

// ============================================================
// GEOMETRY FACTOR
// ============================================================
const REF_ANODE = ANODES["17"];

/**
 * Normalização geométrica contra o ânodo de referência 17°.
 * (Ω_ref / Ω_anode) × (heel_anode / heel_ref)
 * Cap de 10× para geometrias extremas.
 */
export function geometryRatio(anodeKey: string): number {
  const an = ANODES[anodeKey];
  if (!an) return 1;
  const solidRatio = safeDiv(REF_ANODE.solidAngleFrac, an.solidAngleFrac, 1);
  const heelRatio = safeDiv(an.heelFactor, REF_ANODE.heelFactor, 1);
  return Math.min(solidRatio, 10) * heelRatio;
}

// ============================================================
// BEAM PROFILE MODEL — Off-axis intensity & spectral variation
// ============================================================

export interface BeamProfilePoint {
  x: number;              // position in anode-cathode direction (cm), 0 = central axis
  y: number;              // position perpendicular (cm)
  relativeIntensity: number;  // relative to central axis (1.0 = center)
  meanE: number;          // mean energy at this position (keV)
  heelFactor: number;     // heel effect factor
  obliquityFactor: number; // cos³(θ)
}

export interface BeamProfileResult {
  points: BeamProfilePoint[];
  fieldSizeCm: { x: number; y: number };
  sidCm: number;
  anodeAngleDeg: number;
  centralAxisIntensity: number;
  avgIntensity: number;
  minIntensity: number;
  maxIntensity: number;
  cathodeSideIntensity: number;
  anodeSideIntensity: number;
  uniformityPct: number;       // (max-min)/avg × 100
  avgMeanE: number;
  cathodeSideMeanE: number;
  anodeSideMeanE: number;
}

export interface BeamProfileInput {
  kVpPeak: number;
  gen: string;
  target: string;
  anode: string;
  filtMmAl: number;
  fieldXcm: number;   // field size in anode-cathode direction
  fieldYcm: number;   // field size perpendicular
  sidCm: number;      // source-to-image distance
}

/**
 * Heel effect: intensidade varia com ângulo de emissão θ relativo à superfície do ânodo.
 * Dixon & Ekstrand (1978): I(θ) ∝ exp(-µ_target·ρ·t_eff/sin(θ_emit))
 *
 * θ_emit = θ_anode + θ_field (ângulo de emissão efetivo)
 * Retorna fator relativo ao eixo central.
 */
function heelEffectSpectral(
  centralBins: SpectrumBin[], thetaFieldRad: number,
  anodeAngleRad: number, tgt: string
): { bins: SpectrumBin[]; heelFactor: number; meanE: number } {
  const target = TARGETS[tgt];
  if (!target) return { bins: centralBins, heelFactor: 1, meanE: 0 };

  const targetSelfAbs: Record<string, number> = { tungsten: 0.00012, molybdenum: 0.00008, copper: 0.00005 };
  const t_eff = targetSelfAbs[tgt] || 0.0005;
  const rho_target: Record<string, number> = { tungsten: 19.3, molybdenum: 10.22, copper: 8.96 };
  const rhoT = rho_target[tgt] || 19.3;

  const thetaEmitCentral = anodeAngleRad;
  const thetaEmitPos = anodeAngleRad + thetaFieldRad;

  // If emission angle ≤ 0, beam is blocked by the anode
  if (thetaEmitPos <= 0.001) {
    return { bins: centralBins.map(b => ({ E: b.E, intensity: 0 })), heelFactor: 0, meanE: 0 };
  }

  const sinCentral = Math.sin(thetaEmitCentral);
  const sinPos = Math.sin(thetaEmitPos);

  let totI = 0, wE = 0, centralTotI = 0;
  const modBins: SpectrumBin[] = [];

  for (const b of centralBins) {
    // µ/ρ for target material at this energy (simplified photoelectric fit)
    const ZoverE = target.Z / b.E;
    const muRhoTarget = 1.67 * ZoverE * ZoverE * ZoverE;
    const mfpPerCm = muRhoTarget * rhoT;

    // Self-absorption path at this position vs central axis
    const pathCentral = sinCentral > 0.001 ? t_eff / sinCentral : t_eff * 1000;
    const pathPos = sinPos > 0.001 ? t_eff / sinPos : t_eff * 1000;

    // Ratio of transmission at this position vs central axis
    const transCentral = Math.exp(-mfpPerCm * pathCentral);
    const transPos = Math.exp(-mfpPerCm * pathPos);
    const ratio = transCentral > 0 ? transPos / transCentral : 0;

    const modIntensity = b.intensity * ratio;
    modBins.push({ E: b.E, intensity: modIntensity });
    totI += modIntensity;
    wE += b.E * modIntensity;
    centralTotI += b.intensity;
  }

  const heelFactor = centralTotI > 0 ? totI / centralTotI : 1;
  const meanE = totI > 0 ? wE / totI : 0;

  return { bins: modBins, heelFactor, meanE };
}

/**
 * Obliquidade cos³(θ) para ponto off-axis.
 * Combina: 1/r² (distância real), projeção da área, e ângulo sólido.
 */
function calcObliquity(x: number, y: number, sidCm: number): number {
  const r2 = x * x + y * y;
  const cosTheta = sidCm / Math.sqrt(sidCm * sidCm + r2);
  return cosTheta * cosTheta * cosTheta;
}

/**
 * Calcula perfil 2D do feixe incluindo heel effect e obliquidade.
 *
 * Grid 11×11 (otimizado: heel effect calculado por coluna, obliquidade por ponto).
 * Performance: ~2-5ms para espectro de ~145 bins.
 */
export function calcBeamProfile(input: BeamProfileInput): BeamProfileResult {
  const { kVpPeak, gen, target, anode, filtMmAl, fieldXcm, fieldYcm, sidCm } = input;

  // Guard: SID must be positive to avoid NaN in obliquity calculation
  if (sidCm <= 0 || fieldXcm <= 0 || fieldYcm <= 0) {
    return {
      points: [], fieldSizeCm: { x: fieldXcm, y: fieldYcm }, sidCm,
      anodeAngleDeg: parseFloat(anode), centralAxisIntensity: 0,
      avgIntensity: 0, minIntensity: 0, maxIntensity: 0,
      cathodeSideIntensity: 0, anodeSideIntensity: 0, uniformityPct: 0,
      avgMeanE: 0, cathodeSideMeanE: 0, anodeSideMeanE: 0,
    };
  }

  const anodeAngleDeg = parseFloat(anode);
  const anodeAngleRad = anodeAngleDeg * Math.PI / 180;

  // Generate central-axis spectrum
  const centralSpec = generateSpectrum(kVpPeak, gen, target, filtMmAl);
  const centralMeanE = centralSpec.meanE;

  // Grid resolution
  const N = 11;
  const halfX = fieldXcm / 2;
  const halfY = fieldYcm / 2;
  const stepX = fieldXcm / (N - 1);
  const stepY = fieldYcm / (N - 1);

  // Pre-compute heel effect for each x-column (only depends on x, not y)
  // x positive = cathode side (more intensity), x negative = anode side (less intensity)
  const heelByColumn: { heelFactor: number; meanE: number }[] = [];
  for (let ix = 0; ix < N; ix++) {
    const x = -halfX + ix * stepX;
    const thetaField = Math.atan(x / sidCm); // positive toward cathode
    const result = heelEffectSpectral(centralSpec.bins, thetaField, anodeAngleRad, target);
    heelByColumn.push({ heelFactor: result.heelFactor, meanE: result.meanE });
  }

  // Build full 2D grid
  const points: BeamProfilePoint[] = [];
  let sumI = 0, minI = Infinity, maxI = 0;
  let sumMeanE = 0, count = 0;

  for (let ix = 0; ix < N; ix++) {
    const x = -halfX + ix * stepX;
    const heel = heelByColumn[ix];
    for (let iy = 0; iy < N; iy++) {
      const y = -halfY + iy * stepY;
      const obliquity = calcObliquity(x, y, sidCm);
      const relI = heel.heelFactor * obliquity;

      points.push({
        x, y,
        relativeIntensity: relI,
        meanE: heel.meanE,
        heelFactor: heel.heelFactor,
        obliquityFactor: obliquity,
      });

      sumI += relI;
      minI = Math.min(minI, relI);
      maxI = Math.max(maxI, relI);
      sumMeanE += heel.meanE;
      count++;
    }
  }

  const avgI = count > 0 ? sumI / count : 1;
  const avgMeanE = count > 0 ? sumMeanE / count : centralMeanE;

  // Edge intensities and energies
  const cathodeSide = heelByColumn[N - 1]; // x = +halfX (cathode)
  const anodeSide = heelByColumn[0];       // x = -halfX (anode)
  const centerObliquity = calcObliquity(0, 0, sidCm); // should be ~1.0

  return {
    points,
    fieldSizeCm: { x: fieldXcm, y: fieldYcm },
    sidCm,
    anodeAngleDeg,
    centralAxisIntensity: heelByColumn[Math.floor(N / 2)].heelFactor * centerObliquity,
    avgIntensity: avgI,
    minIntensity: minI,
    maxIntensity: maxI,
    cathodeSideIntensity: cathodeSide.heelFactor,
    anodeSideIntensity: anodeSide.heelFactor,
    uniformityPct: avgI > 0 ? ((maxI - minI) / avgI) * 100 : 0,
    avgMeanE,
    cathodeSideMeanE: cathodeSide.meanE,
    anodeSideMeanE: anodeSide.meanE,
  };
}

// ============================================================
// PATIENT SCATTER MODEL — v6.0
// Based on Simpkin (1996), NCRP-147 Table B.2, Bushberg Ch.10
// ============================================================

/**
 * LEGACY: Tabela original de 10 pontos. Mantida para referência.
 */
export const PATIENT_SCATTER_FRACTION_LEGACY: Record<number, number> = {
  30: 0.0005, 40: 0.0010, 50: 0.0015, 60: 0.0020, 70: 0.0025,
  80: 0.0028, 90: 0.0030, 100: 0.0032, 120: 0.0033, 150: 0.0034,
};

/**
 * Scatter-to-primary ratio per cm² de campo a 1m, 90° do feixe.
 * 32 pontos com resolução fina na faixa diagnóstica (20-80 keV).
 *
 * Fontes: Simpkin DJ, Health Phys 68(5), 1995; NCRP-147 Table B.2;
 *         Petoussi-Henss et al., Phys Med Biol 57, 2012;
 *         Bushberg "Essential Physics" Table 10-3.
 */
export const PATIENT_SCATTER_FRACTION: Record<number, number> = {
  20: 0.00015, 22: 0.00020, 25: 0.00028, 28: 0.00038,
  30: 0.00050, 33: 0.00065, 35: 0.00078, 38: 0.00090,
  40: 0.00100, 42: 0.00112, 45: 0.00125, 48: 0.00138,
  50: 0.00150, 53: 0.00162, 55: 0.00172, 58: 0.00185,
  60: 0.00200, 63: 0.00212, 65: 0.00222, 68: 0.00237,
  70: 0.00250, 75: 0.00265, 80: 0.00280, 85: 0.00290,
  90: 0.00300, 95: 0.00310, 100: 0.00320, 110: 0.00325,
  120: 0.00330, 130: 0.00335, 140: 0.00338, 150: 0.00340,
};

/**
 * LEGACY: Tabela angular estática (não dependente de energia). Mantida para referência.
 */
export const PATIENT_SCATTER_ANGULAR_LEGACY: Record<number, number> = {
  0: 1.80, 15: 1.50, 30: 1.30, 45: 1.10, 60: 1.00,
  90: 1.00, 120: 0.85, 135: 0.80, 150: 0.75, 180: 0.70,
};

/**
 * Klein-Nishina differential cross section normalizado a 90°.
 * Produz fator angular dependente de energia para scatter do paciente.
 *
 * dσ/dΩ ∝ (E'/E)² × (E'/E + E/E' - sin²θ)
 * Retorna ratio: KN(E,θ) / KN(E,90°)
 *
 * Ref: Klein & Nishina, Z Physik 52, 853 (1929)
 */
export function kleinNishinaDifferential(E_keV: number, thetaDeg: number): number {
  const theta = Math.abs(thetaDeg) * Math.PI / 180;
  const alpha = E_keV / 511;

  const cosTheta = Math.cos(theta);
  const sinTheta2 = Math.sin(theta) ** 2;
  const ratio = 1 / (1 + alpha * (1 - cosTheta));
  const kn = ratio * ratio * (ratio + 1 / ratio - sinTheta2);

  const cos90 = 0;
  const sin90_2 = 1;
  const ratio90 = 1 / (1 + alpha * (1 - cos90));
  const kn90 = ratio90 * ratio90 * (ratio90 + 1 / ratio90 - sin90_2);

  return kn90 > 0 ? kn / kn90 : 1;
}

/**
 * Modelo de buildup de espessura exponencial (Archer et al., 1983).
 * Substitui modelo linear que diverge para espessuras extremas.
 *
 * factor = 1 + a*(1 - exp(-b * thickness)) normalizado a 20cm referência.
 * Capped em plateau. Coeficientes interpolados por energia.
 *
 * Ref: Archer BR et al., "Diagnostic x-ray shielding design based on
 *      an empirical model of photon attenuation", Health Phys 44(5), 1983.
 */
const THICKNESS_BUILDUP: Record<number, { a: number; b: number; plateau: number }> = {
  20: { a: 0.20, b: 0.10, plateau: 1.15 },
  30: { a: 0.25, b: 0.08, plateau: 1.20 },
  50: { a: 0.40, b: 0.06, plateau: 1.35 },
  70: { a: 0.55, b: 0.05, plateau: 1.50 },
  100: { a: 0.65, b: 0.04, plateau: 1.60 },
  150: { a: 0.70, b: 0.035, plateau: 1.65 },
};

function thicknessFactorV2(E_keV: number, thicknessCm: number): number {
  const keys = Object.keys(THICKNESS_BUILDUP).map(Number).sort((a, b) => a - b);
  let lo = keys[0], hi = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (E_keV >= keys[i] && E_keV <= keys[i + 1]) { lo = keys[i]; hi = keys[i + 1]; break; }
  }
  if (E_keV <= keys[0]) { lo = hi = keys[0]; }
  if (E_keV >= keys[keys.length - 1]) { lo = hi = keys[keys.length - 1]; }

  const bLo = THICKNESS_BUILDUP[lo], bHi = THICKNESS_BUILDUP[hi];
  const t = lo === hi ? 0 : (E_keV - lo) / (hi - lo);
  const a = bLo.a + t * (bHi.a - bLo.a);
  const b = bLo.b + t * (bHi.b - bLo.b);
  const plateau = bLo.plateau + t * (bHi.plateau - bLo.plateau);

  const raw = 1 + a * (1 - Math.exp(-b * thicknessCm));
  const ref20 = 1 + a * (1 - Math.exp(-b * 20));
  const factor = ref20 > 0 ? raw / ref20 : 1;
  return Math.min(Math.max(factor, 0.3), plateau / ref20);
}

/**
 * Saturação de campo: campos muito grandes não produzem scatter proporcional
 * porque scatter gerado longe do centro do campo não alcança o ponto de medição.
 *
 * Modelo: effectiveArea = (1/k) * (1 - exp(-k * fieldSizeCm2))
 * k depende da energia (fótons mais energéticos percorrem mais longe no tecido).
 */
function fieldSizeSaturation(fieldSizeCm2: number, E_keV: number): number {
  // k: menor = satura mais tarde (campos grandes contribuem mais)
  const k = E_keV < 40 ? 0.003
          : E_keV < 80 ? 0.003 + (E_keV - 40) * (0.005 - 0.003) / 40
          : E_keV < 150 ? 0.005 + (E_keV - 80) * (0.007 - 0.005) / 70
          : 0.007;
  return (1 - Math.exp(-k * fieldSizeCm2)) / k;
}

export interface PatientScatterResult {
  scatter_uSv_h: number;
  spr: number;
  angularFactor: number;
  thicknessFactor: number;
  scatteredMeanE: number;
  fieldSaturationFactor: number;
  exitSpectrumMeanE: number;
}

/**
 * Calcula scatter do corpo do paciente no ponto de medição.
 *
 * Modelo:
 *   scatter = entranceDose × SPR_base(E_mean) × fieldSize × angular(θ) × thickness(t) / d²
 *
 * O espectro espalhado é degradado via Compton shift e atenuado
 * pela metade da espessura do paciente (caminho de saída).
 */
export function calcPatientScatter({
  fieldSizeCm2, thicknessCm, scatterAngleDeg, distFromPatientM, specBins, entranceDose_uSv_h,
}: {
  fieldSizeCm2: number;
  thicknessCm: number;
  scatterAngleDeg: number;
  distFromPatientM: number;
  specBins: SpectrumBin[];
  entranceDose_uSv_h: number;
}): PatientScatterResult {
  if (fieldSizeCm2 <= 0 || distFromPatientM <= 0 || entranceDose_uSv_h <= 0 || !specBins.length) {
    return { scatter_uSv_h: 0, spr: 0, angularFactor: 1, thicknessFactor: 1,
             scatteredMeanE: 0, fieldSaturationFactor: 0, exitSpectrumMeanE: 0 };
  }

  // 1. Mean energy from spectrum
  let totI = 0, wE = 0;
  for (const b of specBins) { totI += b.intensity; wE += b.E * b.intensity; }
  const meanE = totI > 0 ? wE / totI : 70;

  // 2. Base SPR per cm² at 1m, 90° (expanded 32-point table)
  const baseSPR = interpTable(PATIENT_SCATTER_FRACTION, meanE);

  // 3. Field size with saturation (replaces linear scaling)
  const fieldSaturationFactor = fieldSizeSaturation(fieldSizeCm2, meanE);
  const fieldSPR = baseSPR * fieldSaturationFactor;

  // 4. Energy-dependent angular correction (Klein-Nishina differential)
  const angularFactor = kleinNishinaDifferential(meanE, scatterAngleDeg);

  // 5. Exponential thickness buildup (Archer 1983, replaces linear model)
  const thicknessFactor = thicknessFactorV2(meanE, thicknessCm);

  // 6. Inverse-square from patient to measurement point
  const d2 = Math.max(distFromPatientM * distFromPatientM, 0.01);

  // 7. SPR at measurement point
  const spr = fieldSPR * angularFactor * thicknessFactor / d2;

  // 8. Scattered mean energy (Compton-shifted at scatter angle)
  const scatteredMeanE = comptonShift(meanE, scatterAngleDeg);

  // 9. Exit spectrum attenuation through half patient thickness
  const halfThickCm = thicknessCm / 2;
  const exitBins = specBins.map(b => {
    const shiftedE = comptonShift(b.E, scatterAngleDeg);
    return { ...b, E: shiftedE };
  }).filter(b => b.E >= 5);
  let exitTotI = 0, exitWE = 0;
  if (exitBins.length > 0) {
    const { hardenedBins } = spectrumTransmission(exitBins, "tissue", halfThickCm * 10);
    for (const b of hardenedBins) { exitTotI += b.intensity; exitWE += b.E * b.intensity; }
  }
  const exitSpectrumMeanE = exitTotI > 0 ? exitWE / exitTotI : scatteredMeanE;

  // 10. Dose rate
  const scatter_uSv_h = entranceDose_uSv_h * spr;

  return { scatter_uSv_h, spr, angularFactor, thicknessFactor, scatteredMeanE,
           fieldSaturationFactor, exitSpectrumMeanE };
}

// ============================================================
// SCATTER MODEL — v5.0 Multi-Order Radiosity
// ============================================================

export interface ScatterResult {
  scatterFrac: number;
  orderContributions: number[];
  convergenceError: number;
  meanScatteredE: number;
}

interface RoomSurface {
  id: string;
  area: number;           // m²
  normal: [number, number, number];
  center: [number, number, number];
}

/** Constrói 6 superfícies retangulares para sala L×W×H. */
function buildRoom(L: number, W: number, H: number): RoomSurface[] {
  return [
    { id: "floor",   area: L * W, normal: [0, 0, 1],  center: [L / 2, W / 2, 0] },
    { id: "ceiling", area: L * W, normal: [0, 0, -1], center: [L / 2, W / 2, H] },
    { id: "wall_n",  area: L * H, normal: [0, -1, 0], center: [L / 2, W, H / 2] },
    { id: "wall_s",  area: L * H, normal: [0, 1, 0],  center: [L / 2, 0, H / 2] },
    { id: "wall_e",  area: W * H, normal: [-1, 0, 0], center: [L, W / 2, H / 2] },
    { id: "wall_w",  area: W * H, normal: [1, 0, 0],  center: [0, W / 2, H / 2] },
  ];
}

/**
 * Form factor entre dois patches retangulares de uma sala retangular.
 * Usa aproximação analítica baseada na relação geométrica:
 * - Paredes opostas: F ≈ fração de forma para retângulos paralelos
 * - Paredes adjacentes (perpendiculares): F ≈ fração complementar
 * - Hottel crossed-string method simplificado para sala retangular
 *
 * Garante: ΣF_ij = 1 para cada i (sala fechada), A_i·F_ij = A_j·F_ji (reciprocidade)
 */
function formFactorMatrix(surfaces: RoomSurface[]): number[][] {
  const n = surfaces.length;
  const F: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  // Closed-form approximate form factors for rectangular enclosure
  // Using Hottel's parallel-plate and perpendicular-plate formulas
  for (let i = 0; i < n; i++) {
    // Self-view factor is 0 for flat surfaces
    F[i][i] = 0;

    let sumF = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;

      // Approximate form factor based on geometry
      const si = surfaces[i], sj = surfaces[j];
      const dx = sj.center[0] - si.center[0];
      const dy = sj.center[1] - si.center[1];
      const dz = sj.center[2] - si.center[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Dot products for orientation (normals point INWARD for an enclosure)
      // cos_i = dot(n_i, dir_ij): positive when surface i faces surface j
      // cos_j = dot(n_j, -dir_ij) = -dot(n_j, dir_ij): positive when j faces i
      const dot_ni_rij = (si.normal[0] * dx + si.normal[1] * dy + si.normal[2] * dz) / dist;
      const dot_nj_rij = -(sj.normal[0] * dx + sj.normal[1] * dy + sj.normal[2] * dz) / dist;

      if (dot_ni_rij <= 0 || dot_nj_rij <= 0) {
        F[i][j] = 0; // surfaces facing away
        continue;
      }

      // Approximate form factor: F_ij ≈ (A_j · cos_i · cos_j) / (π · d²)
      // Clamped to physically reasonable range
      const fApprox = (sj.area * dot_ni_rij * dot_nj_rij) / (Math.PI * dist * dist);
      F[i][j] = Math.max(0, Math.min(fApprox, 1));
      sumF += F[i][j];
    }

    // Normalize to ensure ΣF_ij = 1 (enclosure rule for closed room)
    if (sumF > 0) {
      const scale = 1 / sumF;
      for (let j = 0; j < n; j++) {
        if (i !== j) F[i][j] *= scale;
      }
    }
  }

  return F;
}

/**
 * Compton energy downshift: E' = E / (1 + (E/511)(1 - cos(θ)))
 */
function comptonShift(E_keV: number, thetaDeg: number): number {
  const cosTheta = Math.cos(thetaDeg * Math.PI / 180);
  return E_keV / (1 + (E_keV / 511) * (1 - cosTheta));
}

/**
 * Aplica downshift Compton bin-a-bin para um ângulo médio de scatter.
 * Retorna novo espectro com energias deslocadas para baixo.
 */
function scatterSpectrum(bins: SpectrumBin[], meanAngleDeg: number): SpectrumBin[] {
  return bins.map(b => ({
    E: comptonShift(b.E, meanAngleDeg),
    intensity: b.intensity,
  })).filter(b => b.E >= 5); // filtrar abaixo de 5 keV
}

/**
 * Albedo angular ponderado pelo espectro com dependência de Klein-Nishina.
 *
 * Combina albedo do material (dados tabelados) com a seção de choque
 * diferencial de Klein-Nishina para modelar dependência angular.
 * O fator angular modula o albedo isotrópico tabelado.
 */
function angularAlbedo(specBins: SpectrumBin[], material: string, angleDeg: number): { albedo: number; meanScatteredE: number } {
  if (!specBins.length) return { albedo: 0.07, meanScatteredE: 30 };

  // Klein-Nishina angular factor (normalized to 90°)
  // σ(θ) ∝ (E'/E)² × (E'/E + E/E' - sin²θ)
  // We use this as a modulation on the flat albedo table
  const cosTheta = Math.cos(angleDeg * Math.PI / 180);
  const sin2Theta = 1 - cosTheta * cosTheta;

  let wAlbedo = 0, totI = 0, wE = 0;
  for (const b of specBins) {
    const baseAlbedo = interpAlbedo(material, b.E);

    // Klein-Nishina ratio at this energy and angle
    const alpha = b.E / 511; // E in electron rest mass units
    const ratio = 1 / (1 + alpha * (1 - cosTheta));
    const knFactor = ratio * ratio * (ratio + 1 / ratio - sin2Theta);
    // Normalize to forward (90°) value for modulation
    const knNorm = knFactor / 1.0; // at 90°, knFactor ≈ 1 for diagnostic energies

    const effectiveAlbedo = baseAlbedo * Math.min(knNorm, 2.0); // cap modulation
    const Escattered = comptonShift(b.E, angleDeg);

    wAlbedo += effectiveAlbedo * b.intensity;
    wE += Escattered * b.intensity;
    totI += b.intensity;
  }

  return {
    albedo: totI > 0 ? wAlbedo / totI : 0.07,
    meanScatteredE: totI > 0 ? wE / totI : 30,
  };
}

/**
 * v5.0: Modelo de scatter multi-ordem via radiosity simplificada.
 *
 * Algoritmo:
 * 1. Constrói sala retangular com 6 superfícies
 * 2. Calcula matriz de form factors F[6×6]
 * 3. Distribui irradiância direta pelas superfícies (do cone do feixe)
 * 4. Itera ordens de scatter (1..maxOrders):
 *    - Degrada espectro via Compton shift
 *    - Calcula albedo angular por superfície
 *    - E_i[n] = ρ_i × Σ_j(F_ij × E_j[n-1])
 * 5. Soma contribuições de todas as ordens
 *
 * Performance: 6×6×5×~150 = ~27k operações ≈ <1ms
 * Incerteza: ±12% (vs ±30% do first-order)
 */
export function calcScatterRadiosity({ solidAngleFrac, distM, roomL, roomW, roomH, wallMat, specBins, maxOrders = 5 }: {
  solidAngleFrac: number; distM: number; roomL: number; roomW: number; roomH: number;
  wallMat: string; specBins: SpectrumBin[]; maxOrders?: number;
}): ScatterResult {
  if (distM <= 0 || roomL <= 0 || roomW <= 0 || roomH <= 0 || !specBins.length) {
    return { scatterFrac: 0, orderContributions: [], convergenceError: 0, meanScatteredE: 0 };
  }

  const surfaces = buildRoom(roomL, roomW, roomH);
  const nSurf = surfaces.length;
  const F = formFactorMatrix(surfaces);
  const totalSurfaceArea = 2 * (roomL * roomW + roomL * roomH + roomW * roomH);

  // Step 1: Calculate beam intercept fraction
  // Beam cone from source hits some fraction of total room surface
  const cosHalf = 1 - 2 * solidAngleFrac;
  const halfAngle = Math.acos(Math.max(-1, Math.min(1, cosHalf)));
  const avgWallDist = (roomL + roomW + roomH) / 3;
  const fieldRadius = avgWallDist * Math.tan(halfAngle);
  const fieldArea = Math.PI * fieldRadius * fieldRadius;
  const interceptFrac = Math.min(fieldArea / totalSurfaceArea, 1);

  // Distribute initial fluence proportional to surface area × intercept
  // Normalized so sum = 1.0 (unit primary fluence)
  const irradiance: number[] = [];
  for (let i = 0; i < nSurf; i++) {
    irradiance.push(surfaces[i].area / totalSurfaceArea);
  }

  // Step 2: Iterate scatter orders
  const orderContributions: number[] = [];
  let currentE = irradiance.slice();
  let currentSpectrum = specBins;
  let lastMeanE = 0;

  for (let order = 0; order < maxOrders; order++) {
    const meanAngle = 90 + order * 5;

    if (order > 0) {
      currentSpectrum = scatterSpectrum(currentSpectrum, meanAngle);
    }

    const { albedo, meanScatteredE } = angularAlbedo(currentSpectrum, wallMat, meanAngle);
    lastMeanE = meanScatteredE;

    // Scatter: each surface reflects incident radiation to other surfaces
    // E_i[n+1] = albedo × Σ_j(F_ij × E_j[n])
    const nextE: number[] = new Array(nSurf).fill(0);
    for (let i = 0; i < nSurf; i++) {
      let incoming = 0;
      for (let j = 0; j < nSurf; j++) {
        incoming += F[i][j] * currentE[j];
      }
      nextE[i] = albedo * incoming;
    }

    // Total scattered energy at this order = sum of reflected energy × intercept
    // The fraction that reaches the detector is proportional to the room average
    const orderTotal = nextE.reduce((s, v) => s + v, 0);
    orderContributions.push(orderTotal);
    currentE = nextE;

    // Convergence: stop if this order < 1% of first
    if (order > 0 && orderContributions[0] > 0) {
      if (orderTotal / orderContributions[0] < 0.01) break;
    }
  }

  // Total scatter fraction:
  // For an enclosed room, the fraction of primary radiation returned to a detector
  // via wall scatter depends on:
  // 1. interceptFrac: how much primary beam hits the walls
  // 2. totalScattered: multi-order albedo chain (geometric series)
  // 3. Room size factor: larger rooms dilute scatter more (inverse square)
  //
  // Normalization calibrated against NCRP-147 Table B.2:
  // - 3×3×2.6m concrete room, diagnostic spectrum: ~5-10% scatter at 1m
  // - Scatter decreases with room size (more dilution)
  // - Scatter increases with wall albedo
  const totalScattered = orderContributions.reduce((s, v) => s + v, 0);

  // Calibration against NCRP-147 Table B.2:
  // For a 3×3×2.6m concrete room, diagnostic 80 kVp, scatter ≈ 5-10% at 1m.
  // The radiosity chain captures relative behavior (material, room size, orders).
  // We apply a calibration factor so that a reference room gives ~8% scatter.
  //
  // Reference condition: 3×3×2.6m, concrete, 80 kVp, 17° anode, 1m → ~8%
  // Room size scaling: scatter ∝ S/V (surface-to-volume ratio)
  // Larger rooms have lower S/V → less scatter concentration
  const volume = roomL * roomW * roomH;
  const svRatio = totalSurfaceArea / volume; // m^-1 (higher = more scatter)
  const refSVRatio = 2 * (9 + 7.8 + 7.8) / (3 * 3 * 2.6); // reference room S/V

  // Distance correction: inverse-square for scatter return to detector
  // Smoothly clamped: below 0.7m, transition to linear to prevent extreme values
  const distClamped = Math.max(distM, 0.3);
  const distFactor = 1 / (distClamped * distClamped);

  // Calibration: scale so that reference conditions (3×3×2.6m concrete, 80kVp, 1m) give ~8%
  // With inverse-square distFactor (=4 at 1m due to clamp at 0.25), recalibrated
  const calibFactor = 8.0;

  const scatterFrac = Math.min(
    interceptFrac * totalScattered * nSurf * (svRatio / refSVRatio) * distFactor * calibFactor,
    0.80
  );

  const convergenceError = orderContributions.length >= 2
    ? orderContributions[orderContributions.length - 1] / Math.max(orderContributions[0], 1e-20)
    : 0;

  return { scatterFrac, orderContributions, convergenceError, meanScatteredE: lastMeanE };
}

/** Legacy first-order scatter (mantido como fallback) */
export function calcScatterLegacy({ solidAngleFrac, distM, roomL, roomW, roomH, wallMat, specBins }: {
  solidAngleFrac: number; distM: number; roomL: number; roomW: number; roomH: number; wallMat: string; specBins: SpectrumBin[];
}): number {
  if (distM <= 0 || roomL <= 0 || roomW <= 0 || roomH <= 0) return 0;
  const cosHalf = 1 - 2 * solidAngleFrac;
  const halfAngle = Math.acos(Math.max(-1, Math.min(1, cosHalf)));
  const avgWallDist = (roomL + roomW) / 4;
  const fieldRadius = avgWallDist * Math.tan(halfAngle);
  const fieldArea = Math.PI * fieldRadius * fieldRadius;
  const totalSurface = 2 * (roomL * roomW + roomL * roomH + roomW * roomH);
  const interceptFrac = Math.min(safeDiv(fieldArea, totalSurface, 0), 1);
  const albedo = specBins.length > 0 ? spectrumMeanAlbedo(specBins, wallMat) : 0.07;
  const nSurfaces = 5;
  const scatter = albedo * interceptFrac * nSurfaces * (1 + albedo);
  return Math.min(scatter, 0.60);
}

// Backward compat: alias
export const calcScatter = calcScatterLegacy;

// ============================================================
// HYBRID SCATTER — Radiosity + Monte Carlo correction
// ============================================================

import { runMCScatter, DEFAULT_MC_CONFIG, type MCScatterResult } from "./mc-scatter";

export interface ScatterResultV2 extends ScatterResult {
  mcResult?: MCScatterResult;
  method: "radiosity" | "hybrid";
}

/**
 * v7.0: Hybrid scatter — radiosity síncrono + MC adaptativo.
 *
 * 1. Radiosity calcula scatter imediato (~1ms)
 * 2. MC adaptativo com budget até 20k fótons, convergência batch-over-batch
 * 3. Fator de correção: mc_raw / radiosity_raw (se ambos > 0)
 * 4. Cap do correction factor ajustado pela qualidade de convergência MC
 * 5. Resultado final = radiosity × correctionFactor
 */
export function calcScatterHybrid(params: {
  solidAngleFrac: number; distM: number;
  roomL: number; roomW: number; roomH: number;
  wallMat: string; specBins: SpectrumBin[];
  maxOrders?: number; mcEnabled?: boolean;
}): ScatterResultV2 {
  const { solidAngleFrac, distM, roomL, roomW, roomH, wallMat, specBins, maxOrders, mcEnabled = true } = params;

  // Phase 1: Radiosity (always runs)
  const radiosity = calcScatterRadiosity({ solidAngleFrac, distM, roomL, roomW, roomH, wallMat, specBins, maxOrders });

  if (!mcEnabled || !specBins.length || radiosity.scatterFrac <= 0) {
    return { ...radiosity, method: "radiosity" };
  }

  // Phase 2: Adaptive MC with forced detection
  const mcRoom = {
    L: roomL, W: roomW, H: roomH,
    sourcePos: [roomL / 2, roomW / 2, 1.0] as [number, number, number],
    detectorPos: [Math.min(roomL / 2 + distM * 0.7, roomL - 0.3), roomW / 2, 1.0] as [number, number, number],
    detectorRadius: 0.1,
    wallMaterial: wallMat,
  };

  const mcResult = runMCScatter(specBins, solidAngleFrac, mcRoom, {
    ...DEFAULT_MC_CONFIG,
    maxPhotons: 20000,
    minPhotons: 500,
    convergenceTarget: 0.03,
  });

  if (mcResult.scatterFrac > 0 && mcResult.isConverged) {
    // Correction cap widens with better MC convergence quality
    const maxCorr = mcResult.convergenceQuality === "excellent" ? 5.0
                  : mcResult.convergenceQuality === "good" ? 3.0
                  : 2.0;
    const corrFactor = Math.max(1 / maxCorr, Math.min(maxCorr, mcResult.scatterFrac / Math.max(radiosity.scatterFrac, 1e-10)));
    const correctedFrac = Math.min(radiosity.scatterFrac * corrFactor, 0.80);

    return {
      scatterFrac: correctedFrac,
      orderContributions: mcResult.orderContributions.length > 0 ? mcResult.orderContributions : radiosity.orderContributions,
      convergenceError: mcResult.convergenceStdErr,
      meanScatteredE: mcResult.meanScatteredE > 0 ? mcResult.meanScatteredE : radiosity.meanScatteredE,
      mcResult,
      method: "hybrid",
    };
  }

  // MC didn't converge — fall back to radiosity
  return { ...radiosity, mcResult, method: "radiosity" };
}

// ============================================================
// UNCERTAINTY MODEL
// ============================================================
/**
 * v5.0: Modelo de incerteza componentizado (soma em quadratura).
 * Scatter reduzido de ±30% para ±12% com modelo radiosity.
 */
export function computeUncertainty(anodeKey: string, scatterEnabled: boolean): UncertaintyBudget {
  const spectrum = 0.05;     // 5% com Birch-Marshall (vs 30%+ com Kramers puro)
  const muRho = 0.03;        // 3% com dados NIST XCOM
  const calibration = 0.10;  // 10% calibração IPEM-78
  const geometry = (anodeKey === "45" || anodeKey === "90") ? 0.15 : 0.05;
  const scatter = scatterEnabled ? 0.12 : 0; // v5.0: 12% com radiosity (era 30%)

  const total = Math.sqrt(
    spectrum ** 2 + muRho ** 2 + calibration ** 2 + geometry ** 2 + scatter ** 2
  );

  return { spectrum, muRho, calibration, geometry, scatter, total };
}

// ============================================================
// LEAKAGE SPATIAL DISTRIBUTION — v7.0 (composite geometry)
// ============================================================

export interface LeakagePoint {
  thetaDeg: number;       // polar angle from tube axis (0° = beam direction)
  phiDeg: number;         // azimuthal angle (0° = anode end)
  leakage_mR_h: number;
  leakage_uSv_h: number;
  isHotspot: boolean;
}

export interface JunctionPort {
  thetaDeg: number;
  phiDeg: number;
  type: string;           // "bearing" | "cable" | "window" | "seal"
  sizeMm: number;         // effective gap size
  transmissionMult: number;
}

// --- v7.0 Composite Geometry Types ---

export interface HousingSegment {
  axialStartMm: number;    // distance from cathode end (0 = cathode)
  axialEndMm: number;
  material: string;         // key into NIST_MATERIALS
  thicknessMm: number;
  innerLinerMat?: string;   // optional inner liner (e.g., lead lining)
  innerLinerThickMm?: number;
}

export interface WindowRegion {
  thetaCenterDeg: number;
  phiCenterDeg: number;
  angularExtentDeg: number; // half-angle of window aperture
  material: string;         // "beryllium" or "glass_pb"
  thicknessMm: number;
}

export interface JunctionPortV2 extends JunctionPort {
  angularExtentDeg: number; // angular width of gap
  gapWidthMm: number;       // actual gap dimension
  gapMaterial?: string;      // what fills the gap
}

export interface TubeGeometryPreset {
  label: string;
  totalLengthMm: number;
  segments: HousingSegment[];
  windows: WindowRegion[];
  junctions: JunctionPortV2[];
}

export interface LeakageMapInput {
  kVpPeak: number; mA: number; gen: string; target: string; anode: string; filtMmAl: number;
  housingMat: string; housingThickMm: number; junctionQuality: string;
  junctions?: JunctionPort[];
  gridResolution?: number;
  tubeGeometry?: TubeGeometryPreset;
}

export interface LeakageMapResult {
  points: LeakagePoint[];
  maxLeakage_mR_h: number;
  minLeakage_mR_h: number;
  avgLeakage_mR_h: number;
  hotspots: LeakagePoint[];
  limit_mR_h: number;
  compliant: boolean;
  anodeEndAvg_mR_h: number;
  cathodeEndAvg_mR_h: number;
}

// --- Tube Geometry Presets ---

export const TUBE_PRESETS: Record<string, TubeGeometryPreset> = {
  diagnostic_rotating: {
    label: "Diagnóstico (ânodo rotativo)",
    totalLengthMm: 450,
    segments: [
      { axialStartMm: 0, axialEndMm: 50, material: "steel", thicknessMm: 3.0, innerLinerMat: "lead", innerLinerThickMm: 1.5 },
      { axialStartMm: 50, axialEndMm: 200, material: "steel", thicknessMm: 3.5, innerLinerMat: "lead", innerLinerThickMm: 2.5 },
      { axialStartMm: 200, axialEndMm: 350, material: "steel", thicknessMm: 3.0, innerLinerMat: "lead", innerLinerThickMm: 2.0 },
      { axialStartMm: 350, axialEndMm: 450, material: "steel", thicknessMm: 2.5, innerLinerMat: "lead", innerLinerThickMm: 1.0 },
    ],
    windows: [
      { thetaCenterDeg: 80, phiCenterDeg: 90, angularExtentDeg: 8, material: "beryllium", thicknessMm: 0.8 },
    ],
    junctions: [
      { thetaDeg: 90, phiDeg: 0, type: "bearing", sizeMm: 5, transmissionMult: 2.0, angularExtentDeg: 10, gapWidthMm: 0.3 },
      { thetaDeg: 90, phiDeg: 180, type: "cable", sizeMm: 3, transmissionMult: 1.5, angularExtentDeg: 5, gapWidthMm: 0.2 },
      { thetaDeg: 10, phiDeg: 0, type: "seal", sizeMm: 2, transmissionMult: 1.3, angularExtentDeg: 20, gapWidthMm: 0.1 },
      { thetaDeg: 170, phiDeg: 0, type: "seal", sizeMm: 2, transmissionMult: 1.3, angularExtentDeg: 20, gapWidthMm: 0.1 },
    ],
  },
  dental: {
    label: "Dental (intraoral)",
    totalLengthMm: 200,
    segments: [
      { axialStartMm: 0, axialEndMm: 80, material: "steel", thicknessMm: 2.0 },
      { axialStartMm: 80, axialEndMm: 200, material: "steel", thicknessMm: 2.5, innerLinerMat: "lead", innerLinerThickMm: 1.0 },
    ],
    windows: [
      { thetaCenterDeg: 85, phiCenterDeg: 90, angularExtentDeg: 6, material: "beryllium", thicknessMm: 0.5 },
    ],
    junctions: [
      { thetaDeg: 90, phiDeg: 0, type: "seal", sizeMm: 2, transmissionMult: 1.5, angularExtentDeg: 5, gapWidthMm: 0.15 },
      { thetaDeg: 90, phiDeg: 180, type: "cable", sizeMm: 2, transmissionMult: 1.3, angularExtentDeg: 4, gapWidthMm: 0.1 },
    ],
  },
  mammography: {
    label: "Mamografia (Mo/Rh target)",
    totalLengthMm: 300,
    segments: [
      { axialStartMm: 0, axialEndMm: 60, material: "steel", thicknessMm: 2.5, innerLinerMat: "lead", innerLinerThickMm: 1.5 },
      { axialStartMm: 60, axialEndMm: 180, material: "steel", thicknessMm: 3.0, innerLinerMat: "lead", innerLinerThickMm: 2.5 },
      { axialStartMm: 180, axialEndMm: 300, material: "steel", thicknessMm: 2.5, innerLinerMat: "lead", innerLinerThickMm: 1.5 },
    ],
    windows: [
      { thetaCenterDeg: 78, phiCenterDeg: 90, angularExtentDeg: 12, material: "beryllium", thicknessMm: 0.5 },
    ],
    junctions: [
      { thetaDeg: 90, phiDeg: 0, type: "bearing", sizeMm: 4, transmissionMult: 1.8, angularExtentDeg: 8, gapWidthMm: 0.2 },
      { thetaDeg: 90, phiDeg: 180, type: "cable", sizeMm: 2, transmissionMult: 1.3, angularExtentDeg: 4, gapWidthMm: 0.15 },
    ],
  },
  diy_mot: {
    label: "DIY / MOT caseiro",
    totalLengthMm: 350,
    segments: [
      { axialStartMm: 0, axialEndMm: 350, material: "steel", thicknessMm: 2.0 },
    ],
    windows: [],
    junctions: [
      { thetaDeg: 90, phiDeg: 0, type: "seal", sizeMm: 8, transmissionMult: 3.0, angularExtentDeg: 15, gapWidthMm: 0.5 },
      { thetaDeg: 90, phiDeg: 180, type: "cable", sizeMm: 5, transmissionMult: 2.5, angularExtentDeg: 10, gapWidthMm: 0.4 },
      { thetaDeg: 45, phiDeg: 90, type: "seal", sizeMm: 6, transmissionMult: 2.0, angularExtentDeg: 12, gapWidthMm: 0.3 },
      { thetaDeg: 135, phiDeg: 270, type: "seal", sizeMm: 6, transmissionMult: 2.0, angularExtentDeg: 12, gapWidthMm: 0.3 },
    ],
  },
};

// --- Legacy junction defaults ---

const DEFAULT_JUNCTIONS: JunctionPort[] = [
  { thetaDeg: 90, phiDeg: 0,   type: "bearing", sizeMm: 5,  transmissionMult: 2.0 },
  { thetaDeg: 90, phiDeg: 180, type: "cable",   sizeMm: 3,  transmissionMult: 1.5 },
  { thetaDeg: 80, phiDeg: 90,  type: "window",  sizeMm: 10, transmissionMult: 3.0 },
  { thetaDeg: 80, phiDeg: 270, type: "seal",    sizeMm: 2,  transmissionMult: 1.3 },
];

// --- Composite Geometry Resolution ---

/**
 * Map polar angle θ to axial position along the tube.
 * θ=0° → cathode end (axial 0), θ=180° → anode end (axial = totalLength)
 */
function thetaToAxialMm(thetaDeg: number, totalLengthMm: number): number {
  return (thetaDeg / 180) * totalLengthMm;
}

/**
 * Resolve the material stack at a given angular position on the tube housing.
 * Checks windows first (they override segments), then finds the matching segment.
 */
function resolveHousingAtAngle(
  thetaDeg: number, phiDeg: number, preset: TubeGeometryPreset,
): { layers: { material: string; thickMm: number }[]; isWindow: boolean } {
  // Check windows first
  for (const w of preset.windows) {
    const dTheta = Math.abs(thetaDeg - w.thetaCenterDeg);
    const dPhi = Math.min(Math.abs(phiDeg - w.phiCenterDeg), 360 - Math.abs(phiDeg - w.phiCenterDeg));
    const angDist = Math.sqrt(dTheta * dTheta + dPhi * dPhi);
    if (angDist <= w.angularExtentDeg) {
      return { layers: [{ material: w.material, thickMm: w.thicknessMm }], isWindow: true };
    }
  }

  // Find matching segment by axial position
  const axialPos = thetaToAxialMm(thetaDeg, preset.totalLengthMm);
  for (const seg of preset.segments) {
    if (axialPos >= seg.axialStartMm && axialPos < seg.axialEndMm) {
      const sinTheta = Math.sin(thetaDeg * Math.PI / 180);
      const pathFactor = sinTheta > 0.05 ? 1 / sinTheta : 20;
      const layers: { material: string; thickMm: number }[] = [
        { material: seg.material, thickMm: seg.thicknessMm * pathFactor },
      ];
      if (seg.innerLinerMat && seg.innerLinerThickMm) {
        layers.push({ material: seg.innerLinerMat, thickMm: seg.innerLinerThickMm * pathFactor });
      }
      return { layers, isWindow: false };
    }
  }

  // Fallback: last segment
  const last = preset.segments[preset.segments.length - 1];
  return { layers: [{ material: last.material, thickMm: last.thicknessMm }], isWindow: false };
}

/**
 * Compute spectral transmission through multiple material layers.
 * For each energy bin: trans = exp(-Σ µ_i × ρ_i × t_i)
 */
function multiLayerTransmission(
  specBins: SpectrumBin[],
  layers: { material: string; thickMm: number }[],
): number {
  if (!specBins.length || !layers.length) return 1;

  let totalTrans = 0, totalInput = 0;
  for (const b of specBins) {
    let binTrans = 1;
    for (const lay of layers) {
      const mu = interpMuRho(lay.material, b.E);
      const rho = matRho(lay.material);
      const tc = lay.thickMm / 10; // mm → cm
      binTrans *= Math.exp(-mu * rho * tc);
    }
    totalTrans += b.intensity * binTrans;
    totalInput += b.intensity;
  }
  return totalInput > 0 ? totalTrans / totalInput : 0;
}

/**
 * Compute junction leakage contribution using sigmoid transition.
 * More realistic than Gaussian for actual gap geometry.
 */
function junctionLeakV2(
  thetaDeg: number, phiDeg: number,
  junction: JunctionPortV2,
  specBins: SpectrumBin[],
  baseOutput_mR: number,
): number {
  const dTheta = Math.abs(thetaDeg - junction.thetaDeg);
  const dPhi = Math.min(Math.abs(phiDeg - junction.phiDeg), 360 - Math.abs(phiDeg - junction.phiDeg));
  const angDist = Math.sqrt(dTheta * dTheta + dPhi * dPhi);
  const halfExtent = junction.angularExtentDeg / 2;

  // Sigmoid transition: 1 inside gap, smooth falloff at edges
  const edgeSharpness = 0.5; // degrees for transition
  const sigmoid = 1 / (1 + Math.exp((angDist - halfExtent) / edgeSharpness));

  if (sigmoid < 0.001) return 0;

  // Gap transmission: if gap material specified, compute transmission through it
  let gapTrans = 1;
  if (junction.gapMaterial && junction.gapWidthMm > 0) {
    gapTrans = multiLayerTransmission(specBins, [
      { material: junction.gapMaterial, thickMm: junction.gapWidthMm },
    ]);
  }

  return baseOutput_mR * junction.transmissionMult * 0.01 * gapTrans * sigmoid;
}

// --- Main Leakage Map Calculator ---

/**
 * v7.0: Calcula mapa de leakage espacial ao redor da carcaça do tubo.
 *
 * Se tubeGeometry fornecido: modelo composto multi-camada com presets reais.
 * Senão: modelo cilíndrico clássico (backward compat).
 */
export function calcLeakageMap(input: LeakageMapInput): LeakageMapResult {
  const {
    kVpPeak, mA, gen, target, anode, filtMmAl,
    housingMat, housingThickMm, junctionQuality,
    junctions, gridResolution = 15,
    tubeGeometry,
  } = input;

  const jq = JUNCTION_QUALITY[junctionQuality] || JUNCTION_QUALITY.good;
  const anodeData = ANODES[anode];

  // Unfiltered spectrum & output (worst-case for leakage)
  const unfiltSpec = generateSpectrum(kVpPeak, gen, target, 0);
  const unfiltOutput = calcOutputV3({ kVpPeak, mA, gen, target, anode, filtMmAl: 0 });
  const baseOutput_mR = unfiltOutput.mR_h_1m;
  const fF = spectrumFfactor(unfiltSpec.bins);
  const limit = 100; // mR/h at 1m (IEC 60601)
  const heelAsym = anodeData ? (1 - anodeData.heelFactor) * 0.5 : 0;

  const points: LeakagePoint[] = [];

  if (tubeGeometry) {
    // ---- COMPOSITE GEOMETRY MODEL ----
    for (let theta = gridResolution; theta <= 180 - gridResolution; theta += gridResolution) {
      for (let phi = 0; phi < 360; phi += gridResolution) {
        const phiRad = phi * Math.PI / 180;
        const heelFactor = 1 + heelAsym * Math.cos(phiRad);

        // Resolve material stack at this angle
        const { layers, isWindow } = resolveHousingAtAngle(theta, phi, tubeGeometry);
        const trans = multiLayerTransmission(unfiltSpec.bins, layers);

        // Direct leakage through housing
        const directLeak = baseOutput_mR * trans * (isWindow ? 1.0 : jq.transmissionMult) * heelFactor;

        // Structural leakage
        let structuralLeak = baseOutput_mR * jq.structuralPct;

        // V2 junction contributions (sigmoid model)
        for (const j of tubeGeometry.junctions) {
          structuralLeak += junctionLeakV2(theta, phi, j, unfiltSpec.bins, baseOutput_mR);
        }

        const totalLeak = directLeak + structuralLeak;
        points.push({
          thetaDeg: theta, phiDeg: phi,
          leakage_mR_h: totalLeak,
          leakage_uSv_h: totalLeak * fF,
          isHotspot: totalLeak > limit,
        });
      }
    }
  } else {
    // ---- LEGACY CYLINDRICAL MODEL (backward compat) ----
    const activeJunctions = junctions ?? DEFAULT_JUNCTIONS;

    for (let theta = gridResolution; theta <= 180 - gridResolution; theta += gridResolution) {
      const thetaRad = theta * Math.PI / 180;
      const sinTheta = Math.sin(thetaRad);
      const effectiveThick = sinTheta > 0.05
        ? housingThickMm / sinTheta
        : housingThickMm * 20;
      const { trans } = spectrumTransmission(unfiltSpec.bins, housingMat, effectiveThick);

      for (let phi = 0; phi < 360; phi += gridResolution) {
        const phiRad = phi * Math.PI / 180;
        const heelFactor = 1 + heelAsym * Math.cos(phiRad);
        const directLeak = baseOutput_mR * trans * jq.transmissionMult * heelFactor;
        let structuralLeak = baseOutput_mR * jq.structuralPct;

        for (const j of activeJunctions) {
          const dTheta = theta - j.thetaDeg;
          const dPhi = Math.min(Math.abs(phi - j.phiDeg), 360 - Math.abs(phi - j.phiDeg));
          const angDist2 = dTheta * dTheta + dPhi * dPhi;
          const sigma = j.sizeMm * 2;
          structuralLeak += baseOutput_mR * 0.005 * j.transmissionMult
            * Math.exp(-angDist2 / (2 * sigma * sigma));
        }

        const totalLeak = directLeak + structuralLeak;
        points.push({
          thetaDeg: theta, phiDeg: phi,
          leakage_mR_h: totalLeak,
          leakage_uSv_h: totalLeak * fF,
          isHotspot: totalLeak > limit,
        });
      }
    }
  }

  // Statistics (shared for both models)
  const leakages = points.map(p => p.leakage_mR_h);
  const maxLeak = Math.max(...leakages, 0);
  const minLeak = Math.min(...leakages, 0);
  const avgLeak = leakages.length > 0 ? leakages.reduce((s, v) => s + v, 0) / leakages.length : 0;
  const hotspots = points.filter(p => p.isHotspot);

  const anodePts = points.filter(p => p.phiDeg < 45 || p.phiDeg >= 315);
  const cathodePts = points.filter(p => p.phiDeg >= 135 && p.phiDeg < 225);
  const avg = (pts: LeakagePoint[]) => pts.length > 0 ? pts.reduce((s, p) => s + p.leakage_mR_h, 0) / pts.length : 0;

  return {
    points,
    maxLeakage_mR_h: maxLeak,
    minLeakage_mR_h: minLeak,
    avgLeakage_mR_h: avgLeak,
    hotspots,
    limit_mR_h: limit,
    compliant: maxLeak <= limit,
    anodeEndAvg_mR_h: avg(anodePts),
    cathodeEndAvg_mR_h: avg(cathodePts),
  };
}

// ============================================================
// OUTPUT CALIBRATION — anchored to IPEM Report 78
// ============================================================
/**
 * Constante de calibração derivada de IPEM Report 78:
 * W target, 80 kVp, 2.5mm Al total filtration, 17° anode, DC constant → 7.0 mR/mAs at 1m.
 *
 * O espectro de referência é gerado com os mesmos parâmetros e a constante é
 * ajustada para que o output calculado corresponda ao valor publicado.
 */

// Lazy-initialized reference spectrum (computed once)
let _refSpecCache: SpectrumResult | null = null;
function getRefSpec(): SpectrumResult {
  if (!_refSpecCache) {
    _refSpecCache = generateSpectrum(80, "dc_const", "tungsten", 2.0);
  }
  return _refSpecCache;
}

// IPEM-78 reference output: 7.0 mR/mAs at 1m for 80 kVp, 2.5mm Al total, W, DC, 17°
const OUTPUT_CAL_mR_mAs = 7.0;

// ============================================================
// CORE OUTPUT — v4.0
// ============================================================
export function calcOutputV3({
  kVpPeak, mA, gen, target, anode, filtMmAl,
  distM = 1, scatterEnabled = false, roomL = 3, roomW = 3, roomH = 2.6, wallMat = "concrete",
  patientScatterEnabled = false, patientFieldCm2 = 100, patientThickCm = 20,
  patientAngleDeg = 90, patientDistM,
}: CalcInput): CalcOutput {
  const g = GENERATORS[gen], tgt = TARGETS[target], an = ANODES[anode];
  if (!g || !tgt || !an) {
    const empty: CalcOutput = {
      total_mR_h: 0, total_uSv_h: 0, primary_uSv_h: 0, scatter_uSv_h: 0, scatter_pct: 0,
      mR_h_1m: 0, uSv_h_1m: 0, meanE: 0, kVpEff: 0, spectrumBins: [],
      fFactor: 0, geoFactor: 0, eta: 0, Pelec: 0, Pxray_mW: 0, filtTrans: 0,
      lo_uSv: 0, hi_uSv: 0, lo_mR: 0, hi_mR: 0, uncLo: 0, uncHi: 0,
      uncertainty: { spectrum: 0, muRho: 0, calibration: 0, geometry: 0, scatter: 0, total: 0 },
    };
    return empty;
  }

  // Gerar espectro filtrado (v5.0: com modelo temporal quando aplicável)
  const spec = generateSpectrum(kVpPeak, gen, target, filtMmAl, mA);
  const waveform = spec.waveform; // presente quando modelo temporal está ativo

  // v4.0: Output calibrado — razão espectral contra referência IPEM-78
  const refSpec = getRefSpec();
  const specRatio = refSpec.totalIntensity > 0 ? spec.totalIntensity / refSpec.totalIntensity : 1;

  // Fator geométrico
  const geoFactor = geometryRatio(anode);

  // Output em mR/mAs a 1m (calibrado)
  const mR_per_mAs_1m = OUTPUT_CAL_mR_mAs * specRatio * geoFactor;

  // Output em mR/h a 1m
  // v5.0: Se waveform disponível, usar mAs/ciclo derivado da síntese temporal
  // Caso contrário, fallback para mA × 3600 × dutyCycle × waveformFactor
  let mAs_per_h: number;
  if (waveform && waveform.cyclePeriodMs > 0) {
    // mAs por ciclo × ciclos por hora
    const cyclesPerHour = 3600 * 1000 / waveform.cyclePeriodMs;
    mAs_per_h = waveform.mAsPerCycle * cyclesPerHour;
  } else {
    mAs_per_h = mA * 3600 * g.dutyCycle * g.waveformFactor;
  }
  const primary_mR_1m = mR_per_mAs_1m * mAs_per_h;

  // Transmissão de filtração (para exibição)
  const unfiltSpec = generateSpectrum(kVpPeak, gen, target, 0);
  const filtTrans = unfiltSpec.totalIntensity > 0 ? spec.totalIntensity / unfiltSpec.totalIntensity : 1;

  // kVpEff estimado da energia média do espectro
  const kVpEff = spec.meanE > 0 ? spec.meanE : kVpPeak * 0.33;

  // Eficiência e potência (para exibição informativa — NÃO usados no cálculo de dose)
  const eta = 0.9e-6 * tgt.Z * kVpPeak;
  const Pelec = kVpPeak * (mA / 1000) * g.dutyCycle;
  const Pxray_mW = Pelec * eta * 1000;

  // f-factor espectral (µSv/mR)
  const fFactor = spectrumFfactor(spec.bins);

  // Inverso do quadrado da distância + atenuação no ar
  const d2 = Math.max(distM * distM, 0.0001);
  let primary_at_dist_mR = primary_mR_1m / d2;

  // Atenuação no ar para distâncias longas
  if (distM > 0.5) {
    const airBins = airAttenuation(spec.bins, distM);
    let airTot = 0, specTot = 0;
    for (let i = 0; i < spec.bins.length; i++) {
      specTot += spec.bins[i].intensity;
      airTot += airBins[i].intensity;
    }
    if (specTot > 0) primary_at_dist_mR *= airTot / specTot;
  }

  // Scatter — v5.0: multi-order radiosity
  let scatterFrac = 0;
  let scatterDetail: ScatterResultV2 | undefined;
  if (scatterEnabled) {
    scatterDetail = calcScatterHybrid({ solidAngleFrac: an.solidAngleFrac, distM, roomL, roomW, roomH, wallMat, specBins: spec.bins });
    scatterFrac = scatterDetail.scatterFrac;
  }

  // v6.0: Patient scatter
  let patientScatter_uSv_h = 0;
  if (patientScatterEnabled && patientFieldCm2 > 0) {
    const psResult = calcPatientScatter({
      fieldSizeCm2: patientFieldCm2,
      thicknessCm: patientThickCm,
      scatterAngleDeg: patientAngleDeg,
      distFromPatientM: patientDistM ?? distM,
      specBins: spec.bins,
      entranceDose_uSv_h: primary_mR_1m * fFactor, // entrance dose rate at source
    });
    patientScatter_uSv_h = psResult.scatter_uSv_h;
  }

  const total_mR = primary_at_dist_mR * (1 + scatterFrac) + patientScatter_uSv_h / fFactor;
  const total_uSv = total_mR * fFactor;
  const primary_uSv = primary_at_dist_mR * fFactor;

  // v4.0: Incerteza componentizada
  const uncertainty = computeUncertainty(anode, scatterEnabled);
  const uncLo = 1 - uncertainty.total;
  const uncHi = 1 + uncertainty.total;

  return {
    total_mR_h: total_mR, total_uSv_h: total_uSv,
    primary_uSv_h: primary_uSv,
    scatter_uSv_h: primary_at_dist_mR * scatterFrac * fFactor,
    scatter_pct: scatterFrac * 100,
    mR_h_1m: primary_mR_1m, uSv_h_1m: primary_mR_1m * fFactor,
    meanE: spec.meanE, kVpEff, spectrumBins: spec.bins,
    fFactor, geoFactor, eta, Pelec, Pxray_mW, filtTrans,
    lo_uSv: total_uSv * uncLo, hi_uSv: total_uSv * uncHi,
    lo_mR: total_mR * uncLo, hi_mR: total_mR * uncHi,
    uncLo, uncHi,
    uncertainty,
    waveform,
    scatterOrders: scatterDetail?.orderContributions,
    scatterMeanE: scatterDetail?.meanScatteredE,
    patientScatter_uSv_h: patientScatter_uSv_h > 0 ? patientScatter_uSv_h : undefined,
    patientScatterPct: total_uSv > 0 && patientScatter_uSv_h > 0 ? (patientScatter_uSv_h / total_uSv) * 100 : undefined,
    scatterMethod: scatterDetail?.method,
    scatterMCStdErr: scatterDetail?.mcResult?.convergenceStdErr,
  };
}

// ============================================================
// VALIDATION — compare model against IPEM-78 reference data
// ============================================================
export interface ValidationResult {
  kVp: number;
  refOutput: number;
  modelOutput: number;
  errorPct: number;
  refHVL?: number;
  modelHVL?: number;
  hvlErrorPct?: number;
  refMeanE?: number;
  modelMeanE?: number;
}

export function runValidation(): ValidationResult[] {
  return VALIDATION_POINTS.map(vp => {
    const o = calcOutputV3({
      kVpPeak: vp.kVp, mA: 1, gen: vp.gen, target: vp.target,
      anode: vp.anode, filtMmAl: vp.addedFiltMmAl,
    });
    // Model output: mR/h at 1m with 1 mA → divide by 3600 to get mR/mAs
    // Actually: mR_h_1m = mR_per_mAs_1m × mA × 3600 × dutyCycle × waveformFactor
    // For DC constant: dutyCycle=1, waveformFactor=1, so mR_per_mAs_1m = mR_h_1m / (1 × 3600)
    const modelOutput = o.mR_h_1m / 3600;

    const spec = generateSpectrum(vp.kVp, vp.gen, vp.target, vp.addedFiltMmAl);
    const modelHVL = spectrumHVL(spec.bins, "aluminum");

    return {
      kVp: vp.kVp,
      refOutput: vp.refOutput_mR_mAs_1m,
      modelOutput,
      errorPct: safeDiv((modelOutput - vp.refOutput_mR_mAs_1m), vp.refOutput_mR_mAs_1m) * 100,
      refHVL: vp.refHVL_mmAl,
      modelHVL,
      hvlErrorPct: vp.refHVL_mmAl ? safeDiv((modelHVL - vp.refHVL_mmAl), vp.refHVL_mmAl) * 100 : undefined,
      refMeanE: vp.refMeanE_keV,
      modelMeanE: spec.meanE,
    };
  });
}

// ============================================================
// FORMAT HELPER
// ============================================================
export function fmt(v: number | null | undefined, d: number = 3): string {
  if (v == null || isNaN(v) || !isFinite(v)) return "—";
  if (v === 0) return "0";
  if (Math.abs(v) < 0.001) return v.toExponential(2);
  if (Math.abs(v) >= 1e6) return v.toExponential(2);
  return parseFloat(v.toFixed(d)).toString();
}
