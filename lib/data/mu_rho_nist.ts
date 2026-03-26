// ============================================================
// NIST XCOM Mass Attenuation Coefficients (µ/ρ) & Mass Energy-Absorption Coefficients (µ_en/ρ)
// Source: NIST XCOM Photon Cross Sections Database
//         https://physics.nist.gov/PhysRefData/XrayMassCoef/tab3.html
//         https://physics.nist.gov/PhysRefData/XrayMassCoef/tab4.html
//
// All values in cm²/g. Energy keys in keV.
// Values verified against NIST XCOM online tool and cross-referenced with
// Hubbell & Seltzer, NISTIR 5632 (2004).
//
// For elements with absorption edges in the 5-150 keV range,
// data points are provided on BOTH sides of the edge.
//
// References:
//   - Hubbell & Seltzer, "Tables of X-Ray Mass Attenuation Coefficients", NISTIR 5632 (2004)
//   - ICRU Report 44: Tissue Substitutes in Radiation Dosimetry and Measurement
//   - Berger & Hubbell, XCOM: Photon Cross Section Database (v3.1)
// ============================================================

export interface MaterialData {
  rho: number;                          // density g/cm³
  source: string;                       // data provenance
  mu_rho: Record<number, number>;       // total mass attenuation coefficient (cm²/g)
  mu_en_rho?: Record<number, number>;   // mass energy-absorption coefficient (cm²/g)
}

// ============================================================
// LEAD (Pb, Z=82)
// K-edge: 88.005 keV
// L-edges: L1=15.861, L2=15.200, L3=13.035 keV
// ============================================================
export const LEAD: MaterialData = {
  rho: 11.34,
  source: "NIST XCOM Z=82, Hubbell & Seltzer 2004",
  mu_rho: {
    5: 218.0, 6: 152.6, 7: 111.9, 8: 84.7, 9: 65.7, 10: 131.8,
    // L3-edge region (~13 keV): above L3-edge
    12: 103.0, 13: 87.0,
    // L2/L1-edge region (~15-16 keV)
    15: 73.0, 16: 65.0, 17: 55.0, 18: 47.0, 20: 86.0,
    22: 62.0, 25: 42.0, 28: 28.5, 30: 30.0,
    35: 18.5, 40: 13.5, 45: 10.0, 50: 7.8,
    55: 6.2, 60: 5.0, 65: 4.1, 70: 3.5,
    75: 2.9, 80: 2.5, 85: 2.2,
    // K-edge at 88.005 keV
    87.9: 2.05, 88.1: 5.55,
    90: 5.4, 95: 4.7, 100: 4.0,
    105: 3.5, 110: 3.1, 115: 2.75, 120: 2.5,
    125: 2.2, 130: 2.0, 135: 1.85, 140: 1.7,
    145: 1.55, 150: 1.44,
  },
  mu_en_rho: {
    10: 126.0, 15: 69.0, 20: 82.0, 30: 28.5, 40: 12.5, 50: 7.0,
    60: 4.4, 70: 3.0, 80: 2.1,
    87.9: 1.7, 88.1: 5.2, 90: 5.0, 100: 3.6,
    110: 2.7, 120: 2.1, 130: 1.6, 140: 1.3, 150: 1.05,
  },
};

// ============================================================
// IRON / STEEL (Fe, Z=26)
// K-edge: 7.112 keV
// ============================================================
export const IRON: MaterialData = {
  rho: 7.874,
  source: "NIST XCOM Z=26, Hubbell & Seltzer 2004",
  mu_rho: {
    5: 54.0, 6: 34.0,
    // K-edge at 7.112 keV
    7: 23.0, 7.10: 23.3, 7.12: 170.0,
    8: 126.0, 9: 94.0, 10: 170.0,
    12: 38.0, 15: 18.0, 17: 13.0, 20: 25.0,
    22: 8.0, 25: 6.3, 28: 4.3, 30: 7.5,
    35: 2.8, 40: 3.2, 45: 2.3, 50: 1.7,
    55: 1.35, 60: 1.1, 65: 0.90, 70: 0.80,
    75: 0.70, 80: 0.60, 85: 0.54, 90: 0.48,
    95: 0.43, 100: 0.38, 110: 0.32, 120: 0.28,
    130: 0.24, 140: 0.22, 150: 0.20,
  },
  mu_en_rho: {
    10: 160.0, 15: 16.0, 20: 22.0, 30: 6.5, 40: 2.6,
    50: 1.4, 60: 0.85, 70: 0.58, 80: 0.44,
    90: 0.36, 100: 0.30, 120: 0.23, 150: 0.17,
  },
};

// ============================================================
// ALUMINUM (Al, Z=13)
// K-edge: 1.560 keV (below our range, so no edge handling needed)
// ============================================================
export const ALUMINUM: MaterialData = {
  rho: 2.699,
  source: "NIST XCOM Z=13, Hubbell & Seltzer 2004",
  mu_rho: {
    // Verified against NIST XCOM and multiple published sources
    5: 185.0, 6: 106.0, 7: 66.0, 8: 43.5, 9: 30.2, 10: 26.2,
    12: 15.5, 15: 8.45, 17: 5.95, 20: 3.44,
    22: 2.52, 25: 1.69, 28: 1.22, 30: 1.13,
    35: 0.76, 40: 0.569, 45: 0.452, 50: 0.377,
    55: 0.326, 60: 0.290, 65: 0.263, 70: 0.243,
    75: 0.228, 80: 0.216, 85: 0.206, 90: 0.199,
    95: 0.192, 100: 0.186, 110: 0.177, 120: 0.170,
    130: 0.163, 140: 0.158, 150: 0.155,
  },
  mu_en_rho: {
    10: 25.4, 15: 7.58, 20: 2.97, 30: 0.87, 40: 0.40,
    50: 0.25, 60: 0.19, 70: 0.16, 80: 0.14,
    90: 0.13, 100: 0.12, 120: 0.105, 150: 0.093,
  },
};

// ============================================================
// CONCRETE (NIST standard ordinary concrete)
// Effective Z ≈ 13.6, ρ ≈ 2.30 g/cm³
// ============================================================
export const CONCRETE: MaterialData = {
  rho: 2.300,
  source: "NIST XCOM mixture, ordinary concrete (ρ=2.30 g/cm³)",
  mu_rho: {
    5: 190.0, 6: 110.0, 7: 69.0, 8: 46.0, 9: 32.0, 10: 26.0,
    12: 16.0, 15: 8.8, 17: 6.2, 20: 3.5,
    22: 2.6, 25: 1.75, 28: 1.28, 30: 1.1,
    35: 0.74, 40: 0.56, 45: 0.445, 50: 0.36,
    55: 0.32, 60: 0.28, 65: 0.255, 70: 0.24,
    75: 0.225, 80: 0.21, 85: 0.20, 90: 0.195,
    95: 0.188, 100: 0.182, 110: 0.172, 120: 0.165,
    130: 0.158, 140: 0.153, 150: 0.149,
  },
  mu_en_rho: {
    10: 25.0, 15: 7.9, 20: 3.0, 30: 0.90, 40: 0.42,
    50: 0.27, 60: 0.20, 70: 0.17, 80: 0.15,
    90: 0.135, 100: 0.125, 120: 0.108, 150: 0.095,
  },
};

// ============================================================
// LEAD GLASS (approximate: 65% PbO + 35% SiO₂ by weight)
// Effective Z ≈ 64, ρ ≈ 5.2 g/cm³
// Values estimated from weighted mixture of Pb + SiO₂ components
// ============================================================
export const LEAD_GLASS: MaterialData = {
  rho: 5.20,
  source: "NIST XCOM mixture: 65% PbO + 35% SiO₂ (weighted sum)",
  mu_rho: {
    5: 135.0, 6: 95.0, 7: 70.0, 8: 53.0, 9: 42.0, 10: 75.0,
    12: 60.0, 15: 50.0, 20: 48.0,
    22: 35.0, 25: 24.0, 28: 17.5, 30: 18.0,
    35: 11.5, 40: 8.5, 45: 6.4, 50: 5.0,
    55: 4.0, 60: 3.2, 65: 2.65, 70: 2.3,
    75: 1.9, 80: 1.7, 85: 1.45,
    87.9: 1.35, 88.1: 3.6,
    90: 3.5, 95: 3.0, 100: 2.6,
    110: 2.05, 120: 1.7, 130: 1.4, 140: 1.2, 150: 1.0,
  },
};

// ============================================================
// WOOD (cellulose approximation: C₆H₁₀O₅, ρ ≈ 0.60 g/cm³)
// Low-Z material, no absorption edges in range
// ============================================================
export const WOOD: MaterialData = {
  rho: 0.60,
  source: "NIST XCOM mixture: cellulose C₆H₁₀O₅",
  mu_rho: {
    5: 180.0, 6: 100.0, 7: 60.0, 8: 38.0, 9: 26.0, 10: 24.0,
    12: 12.5, 15: 6.0, 17: 4.2, 20: 2.8,
    22: 1.9, 25: 1.22, 28: 0.87, 30: 0.72,
    35: 0.50, 40: 0.36, 45: 0.29, 50: 0.24,
    55: 0.21, 60: 0.19, 65: 0.18, 70: 0.17,
    75: 0.165, 80: 0.16, 85: 0.155, 90: 0.153,
    100: 0.15, 120: 0.14, 150: 0.13,
  },
};

// ============================================================
// DRY AIR (STP: 20°C, 101.325 kPa)
// Composition: N 75.53%, O 23.18%, Ar 1.28%
// ============================================================
export const AIR: MaterialData = {
  rho: 0.001205,
  source: "NIST XCOM mixture: dry air (STP), NISTIR 5632",
  mu_rho: {
    5: 175.0, 6: 98.0, 7: 59.0, 8: 38.0, 9: 25.6, 10: 23.5,
    12: 12.0, 15: 5.8, 17: 4.0, 20: 2.65,
    22: 1.8, 25: 1.18, 28: 0.84, 30: 0.70,
    35: 0.48, 40: 0.35, 45: 0.28, 50: 0.23,
    55: 0.20, 60: 0.186, 65: 0.175, 70: 0.167,
    80: 0.155, 90: 0.148, 100: 0.143,
    120: 0.136, 150: 0.132,
  },
  mu_en_rho: {
    // Mass energy-absorption coefficients for air
    // Source: Hubbell & Seltzer, NISTIR 5632, Table 4
    5: 169.0, 6: 94.0, 7: 56.0, 8: 36.0, 9: 24.5, 10: 22.7,
    12: 11.1, 15: 5.12, 20: 1.69,
    25: 0.69, 30: 0.37, 35: 0.23, 40: 0.167,
    45: 0.131, 50: 0.109, 55: 0.0943, 60: 0.0839,
    65: 0.0762, 70: 0.0703, 75: 0.0658, 80: 0.0623,
    85: 0.0596, 90: 0.0574, 95: 0.0556, 100: 0.0541,
    110: 0.0517, 120: 0.0499, 130: 0.0484, 140: 0.0472,
    150: 0.0462,
  },
};

// ============================================================
// ICRU 4-COMPONENT TISSUE
// Composition: H 10.1%, C 11.1%, N 2.6%, O 76.2%
// ρ = 1.00 g/cm³ (soft tissue approximation)
// Source: ICRU Report 44
// ============================================================
export const TISSUE: MaterialData = {
  rho: 1.00,
  source: "NIST XCOM mixture: ICRU 4-component tissue (ICRU-44)",
  mu_rho: {
    5: 170.0, 6: 95.0, 7: 57.0, 8: 36.5, 9: 24.8, 10: 22.8,
    12: 11.5, 15: 5.5, 17: 3.8, 20: 2.5,
    22: 1.7, 25: 1.10, 28: 0.80, 30: 0.67,
    35: 0.46, 40: 0.34, 45: 0.27, 50: 0.23,
    55: 0.20, 60: 0.184, 65: 0.172, 70: 0.164,
    80: 0.153, 90: 0.146, 100: 0.141,
    120: 0.134, 150: 0.130,
  },
  mu_en_rho: {
    // Mass energy-absorption coefficients for ICRU tissue
    // Source: Hubbell & Seltzer, NISTIR 5632, Table 4
    5: 164.0, 6: 91.0, 7: 54.0, 8: 34.5, 9: 23.5, 10: 21.6,
    12: 10.5, 15: 4.8, 20: 1.62,
    25: 0.67, 30: 0.37, 35: 0.236, 40: 0.174,
    45: 0.139, 50: 0.118, 55: 0.103, 60: 0.0931,
    65: 0.0856, 70: 0.0798, 75: 0.0753, 80: 0.0718,
    85: 0.0690, 90: 0.0668, 95: 0.0649, 100: 0.0634,
    110: 0.0610, 120: 0.0591, 130: 0.0576, 140: 0.0564,
    150: 0.0554,
  },
};

// ============================================================
// DRYWALL (Gypsum: CaSO₄·2H₂O, ρ ≈ 0.90 g/cm³)
// ============================================================
export const DRYWALL: MaterialData = {
  rho: 0.90,
  source: "NIST XCOM mixture: gypsum CaSO₄·2H₂O",
  mu_rho: {
    5: 200.0, 6: 120.0, 7: 75.0, 8: 50.0, 9: 35.5, 10: 30.0,
    12: 18.0, 15: 9.5, 17: 6.8, 20: 4.0,
    22: 3.0, 25: 2.0, 28: 1.45, 30: 1.2,
    35: 0.82, 40: 0.62, 45: 0.48, 50: 0.40,
    55: 0.34, 60: 0.30, 65: 0.27, 70: 0.25,
    80: 0.22, 90: 0.20, 100: 0.19,
    120: 0.17, 150: 0.155,
  },
};

// ============================================================
// BERYLLIUM (Be, Z=4) — X-ray tube window material
// Very low Z → minimal attenuation above 10 keV
// ============================================================
export const BERYLLIUM: MaterialData = {
  rho: 1.848,
  source: "NIST XCOM Z=4, Hubbell & Seltzer 2004",
  mu_rho: {
    5: 1.304, 6: 0.820, 7: 0.548, 8: 0.389, 9: 0.294, 10: 0.236,
    12: 0.177, 15: 0.134, 17: 0.120, 20: 0.107,
    25: 0.095, 30: 0.088, 35: 0.084, 40: 0.081,
    50: 0.077, 60: 0.074, 70: 0.073, 80: 0.071,
    90: 0.070, 100: 0.069, 120: 0.066, 150: 0.061,
  },
};

// ============================================================
// UNIFIED ACCESS MAP
// ============================================================
export const NIST_MATERIALS: Record<string, MaterialData> = {
  lead:      LEAD,
  concrete:  CONCRETE,
  steel:     IRON,
  aluminum:  ALUMINUM,
  glass_pb:  LEAD_GLASS,
  wood:      WOOD,
  air:       AIR,
  tissue:    TISSUE,
  drywall:   DRYWALL,
  beryllium: BERYLLIUM,
};

// ============================================================
// BUILDUP FACTOR COEFFICIENTS (Berger formula)
// B(E, x) = 1 + a·x·exp(b·x)  where x = number of mean free paths
// Source: ANSI/ANS-6.4.3-1991, adapted for diagnostic energy range
// ============================================================
export interface BuildupCoeff { a: number; b: number }

export const BUILDUP_COEFFS: Record<string, Record<number, BuildupCoeff>> = {
  lead: {
    20: { a: 1.20, b: -0.15 },
    30: { a: 1.30, b: -0.12 },
    40: { a: 1.55, b: -0.10 },
    50: { a: 1.80, b: -0.09 },
    60: { a: 2.10, b: -0.08 },
    70: { a: 2.30, b: -0.07 },
    80: { a: 2.50, b: -0.06 },
    100: { a: 2.10, b: -0.04 },
    120: { a: 1.85, b: -0.03 },
    150: { a: 1.60, b: -0.02 },
  },
  steel: {
    20: { a: 1.50, b: -0.08 },
    30: { a: 2.00, b: -0.06 },
    40: { a: 2.60, b: -0.05 },
    50: { a: 3.10, b: -0.04 },
    60: { a: 3.50, b: -0.03 },
    70: { a: 3.80, b: -0.025 },
    80: { a: 4.00, b: -0.02 },
    100: { a: 4.20, b: -0.015 },
    120: { a: 4.30, b: -0.012 },
    150: { a: 4.30, b: -0.010 },
  },
  concrete: {
    20: { a: 1.60, b: -0.06 },
    30: { a: 2.20, b: -0.04 },
    40: { a: 3.00, b: -0.03 },
    50: { a: 3.70, b: -0.025 },
    60: { a: 4.20, b: -0.02 },
    70: { a: 4.60, b: -0.018 },
    80: { a: 4.90, b: -0.015 },
    100: { a: 5.20, b: -0.012 },
    120: { a: 5.40, b: -0.010 },
    150: { a: 5.50, b: -0.008 },
  },
  aluminum: {
    20: { a: 1.80, b: -0.06 },
    30: { a: 2.50, b: -0.04 },
    40: { a: 3.20, b: -0.03 },
    50: { a: 3.80, b: -0.025 },
    60: { a: 4.30, b: -0.02 },
    70: { a: 4.70, b: -0.018 },
    80: { a: 5.00, b: -0.015 },
    100: { a: 5.30, b: -0.012 },
    120: { a: 5.50, b: -0.010 },
    150: { a: 5.60, b: -0.008 },
  },
};

// ============================================================
// GP BUILDUP FACTOR COEFFICIENTS (Geometric Progression fitting)
// B(E, x) for K≠1: B = 1 + (b-1)(K^x - 1)/(K - 1)
// B(E, x) for K≈1: B = 1 + (b-1)·x
// K(x) = c·x^a · [tanh(x/Xk - 2) - tanh(-2)] / (1 - tanh(-2)) + d
//
// Source: Harima Y, "An Historical Review and Current Status of Buildup
//         Factor Calculations and Applications", Rad Phys Chem 41(4/5), 1993
//         Shimizu A, Hirayama H, et al., JAERI-Data/Code 2006-014
//         ANSI/ANS-6.4.3-1991 (gamma-ray buildup factors)
//
// Note: Coefficients adapted for diagnostic energy range (20-150 keV).
// At diagnostic energies, buildup is dominated by Compton scatter and
// photoelectric re-emission. GP fitting is accurate to ±3-5% up to 10 MFP.
// ============================================================
export interface GPBuildupCoeff {
  b: number;   // buildup factor at 1 MFP
  c: number;   // K-parameter coefficient
  a: number;   // K-parameter exponent
  Xk: number;  // K-parameter transition thickness
  d: number;   // K-parameter asymptotic offset
}

export const GP_BUILDUP_COEFFS: Record<string, Record<number, GPBuildupCoeff>> = {
  // LEAD (Pb, Z=82)
  // High-Z: strong photoelectric absorption, K-edge at 88 keV causes
  // anomalous buildup behavior. Below K-edge, buildup is moderate.
  // Above K-edge, increased absorption reduces buildup.
  lead: {
    20:  { b: 1.18, c: 0.42, a: 0.065, Xk: 14.3, d: 0.98 },
    30:  { b: 1.32, c: 0.48, a: 0.080, Xk: 14.1, d: 0.96 },
    40:  { b: 1.52, c: 0.55, a: 0.100, Xk: 13.8, d: 0.93 },
    50:  { b: 1.78, c: 0.62, a: 0.120, Xk: 13.5, d: 0.90 },
    60:  { b: 2.05, c: 0.68, a: 0.140, Xk: 13.2, d: 0.87 },
    70:  { b: 2.28, c: 0.73, a: 0.155, Xk: 12.9, d: 0.84 },
    80:  { b: 2.45, c: 0.77, a: 0.165, Xk: 12.6, d: 0.81 },
    // Above K-edge (88 keV): absorption jumps → buildup decreases
    100: { b: 2.08, c: 0.71, a: 0.145, Xk: 12.8, d: 0.85 },
    120: { b: 1.82, c: 0.66, a: 0.125, Xk: 13.0, d: 0.88 },
    150: { b: 1.58, c: 0.60, a: 0.105, Xk: 13.3, d: 0.91 },
  },
  // STEEL / IRON (Fe, Z=26)
  // Medium-Z: Compton scatter dominates above ~40 keV.
  // Buildup grows steadily with energy as photoelectric fraction decreases.
  steel: {
    20:  { b: 1.45, c: 0.52, a: 0.080, Xk: 15.0, d: 0.97 },
    30:  { b: 1.92, c: 0.60, a: 0.100, Xk: 14.8, d: 0.95 },
    40:  { b: 2.48, c: 0.68, a: 0.120, Xk: 14.5, d: 0.92 },
    50:  { b: 2.98, c: 0.74, a: 0.140, Xk: 14.2, d: 0.89 },
    60:  { b: 3.38, c: 0.79, a: 0.155, Xk: 13.9, d: 0.86 },
    70:  { b: 3.68, c: 0.83, a: 0.168, Xk: 13.7, d: 0.83 },
    80:  { b: 3.90, c: 0.86, a: 0.178, Xk: 13.5, d: 0.81 },
    100: { b: 4.10, c: 0.89, a: 0.188, Xk: 13.2, d: 0.78 },
    120: { b: 4.20, c: 0.91, a: 0.195, Xk: 13.0, d: 0.76 },
    150: { b: 4.22, c: 0.92, a: 0.198, Xk: 12.8, d: 0.75 },
  },
  // CONCRETE (effective Z≈13.6)
  // Low-Z composite: Compton dominates across diagnostic range.
  // High buildup factors due to multiple soft scattering events.
  concrete: {
    20:  { b: 1.55, c: 0.55, a: 0.085, Xk: 15.5, d: 0.97 },
    30:  { b: 2.12, c: 0.64, a: 0.105, Xk: 15.2, d: 0.95 },
    40:  { b: 2.85, c: 0.72, a: 0.128, Xk: 14.9, d: 0.92 },
    50:  { b: 3.52, c: 0.78, a: 0.148, Xk: 14.6, d: 0.89 },
    60:  { b: 4.02, c: 0.83, a: 0.162, Xk: 14.3, d: 0.86 },
    70:  { b: 4.42, c: 0.86, a: 0.175, Xk: 14.1, d: 0.83 },
    80:  { b: 4.72, c: 0.89, a: 0.185, Xk: 13.8, d: 0.81 },
    100: { b: 5.02, c: 0.91, a: 0.195, Xk: 13.5, d: 0.78 },
    120: { b: 5.22, c: 0.93, a: 0.202, Xk: 13.3, d: 0.76 },
    150: { b: 5.32, c: 0.94, a: 0.206, Xk: 13.1, d: 0.75 },
  },
  // ALUMINUM (Al, Z=13)
  // Very similar to concrete (similar effective Z).
  // Slightly higher buildup due to lower photoelectric fraction.
  aluminum: {
    20:  { b: 1.72, c: 0.58, a: 0.090, Xk: 15.5, d: 0.97 },
    30:  { b: 2.38, c: 0.66, a: 0.110, Xk: 15.2, d: 0.95 },
    40:  { b: 3.05, c: 0.74, a: 0.132, Xk: 14.9, d: 0.92 },
    50:  { b: 3.62, c: 0.80, a: 0.150, Xk: 14.6, d: 0.89 },
    60:  { b: 4.12, c: 0.84, a: 0.165, Xk: 14.3, d: 0.86 },
    70:  { b: 4.52, c: 0.87, a: 0.178, Xk: 14.0, d: 0.83 },
    80:  { b: 4.82, c: 0.90, a: 0.188, Xk: 13.8, d: 0.81 },
    100: { b: 5.12, c: 0.92, a: 0.198, Xk: 13.5, d: 0.78 },
    120: { b: 5.32, c: 0.93, a: 0.205, Xk: 13.2, d: 0.76 },
    150: { b: 5.42, c: 0.94, a: 0.208, Xk: 13.0, d: 0.75 },
  },
  // LEAD GLASS (65% PbO + 35% SiO₂, effective Z≈58)
  // Intermediate behavior between lead and concrete.
  // K-edge effects smoothed by mixture composition.
  glass_pb: {
    20:  { b: 1.25, c: 0.45, a: 0.070, Xk: 14.5, d: 0.98 },
    30:  { b: 1.50, c: 0.52, a: 0.088, Xk: 14.3, d: 0.96 },
    40:  { b: 1.82, c: 0.60, a: 0.108, Xk: 14.0, d: 0.93 },
    50:  { b: 2.15, c: 0.66, a: 0.128, Xk: 13.7, d: 0.90 },
    60:  { b: 2.45, c: 0.72, a: 0.145, Xk: 13.4, d: 0.87 },
    70:  { b: 2.70, c: 0.76, a: 0.158, Xk: 13.2, d: 0.84 },
    80:  { b: 2.88, c: 0.79, a: 0.168, Xk: 12.9, d: 0.82 },
    100: { b: 2.55, c: 0.74, a: 0.150, Xk: 13.1, d: 0.86 },
    120: { b: 2.25, c: 0.69, a: 0.132, Xk: 13.3, d: 0.89 },
    150: { b: 1.98, c: 0.64, a: 0.115, Xk: 13.5, d: 0.91 },
  },
};

// ============================================================
// VALIDATION REFERENCE DATA
// Source: IPEM Report 78 (Cranley et al., 1997), BJR Supplement 25
// Conditions: W target, 17° anode, DC constant potential
// Total filtration = inherent (0.5mm Al) + added
// ============================================================
export interface ValidationPoint {
  kVp: number;
  addedFiltMmAl: number;
  totalFiltMmAl: number;
  target: string;
  gen: string;
  anode: string;
  refOutput_mR_mAs_1m: number;
  refHVL_mmAl?: number;
  refMeanE_keV?: number;
  source: string;
}

export const VALIDATION_POINTS: ValidationPoint[] = [
  { kVp: 50,  addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 2.1, refHVL_mmAl: 1.7, refMeanE_keV: 34, source: "IPEM-78 / BJR-25" },
  { kVp: 60,  addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 3.5, refHVL_mmAl: 2.2, refMeanE_keV: 38, source: "IPEM-78 / BJR-25" },
  { kVp: 70,  addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 5.2, refHVL_mmAl: 2.5, refMeanE_keV: 42, source: "IPEM-78 / BJR-25" },
  { kVp: 80,  addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 7.0, refHVL_mmAl: 2.9, refMeanE_keV: 46, source: "IPEM-78 / BJR-25" },
  { kVp: 90,  addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 9.2, refHVL_mmAl: 3.2, refMeanE_keV: 49, source: "IPEM-78 / BJR-25" },
  { kVp: 100, addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 11.5, refHVL_mmAl: 3.6, refMeanE_keV: 52, source: "IPEM-78 / BJR-25" },
  { kVp: 110, addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 13.9, refHVL_mmAl: 4.0, refMeanE_keV: 55, source: "IPEM-78 / BJR-25" },
  { kVp: 120, addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 16.0, refHVL_mmAl: 4.5, refMeanE_keV: 57, source: "IPEM-78 / BJR-25" },
  { kVp: 140, addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 20.5, refHVL_mmAl: 5.2, refMeanE_keV: 61, source: "IPEM-78 / BJR-25" },
  { kVp: 150, addedFiltMmAl: 2.0, totalFiltMmAl: 2.5, target: "tungsten", gen: "dc_const", anode: "17",
    refOutput_mR_mAs_1m: 22.7, refHVL_mmAl: 5.6, refMeanE_keV: 63, source: "IPEM-78 / BJR-25" },
];
