"use client";

import { useState, useMemo, createContext, useContext } from "react";
import {
  GENERATORS, ANODES, TARGETS, SHIELDS, WALL_ALBEDO, JUNCTION_QUALITY, DOSE_LIMITS_TABLE,
  TUBE_PRESETS,
  generateSpectrum, spectrumTransmission, spectrumHVL, spectrumFfactor,
  interpHVL, calcOutputV3, calcBeamProfile, calcLeakageMap, fmt, safeDiv, safeSqrt,
  runValidation, computeUncertainty,
  type SpectrumBin, type UncertaintyBudget, type ValidationResult,
  type WaveformResult, type WaveformPoint, type BeamProfileResult, type LeakageMapResult,
  type TubeGeometryPreset,
} from "../lib/physics";

// ============================================================
// THEME
// ============================================================
const C = {
  bg: "#06080d", card: "#0c0e16", card2: "#10131d",
  bdr: "#181d2a", bdr2: "#1e2436",
  text: "#cdd3e4", mut: "#5a6280",
  accent: "#d4890a", accentDim: "#d4890a30",
  safe: "#22c55e", warn: "#eab308", danger: "#ef4444", info: "#3b82f6",
  inputBg: "#080a12", inputBdr: "#1a1f30",
  purple: "#8b5cf6",
};

const font = {
  mono: "'JetBrains Mono', 'SF Mono', monospace",
  sans: "'IBM Plex Sans', -apple-system, sans-serif",
};

// ============================================================
// UI PRIMITIVES
// ============================================================
function Num({ label, value, onChange, unit, step = 1, help, min = 0 }: {
  label: string; value: number; onChange: (v: number) => void; unit?: string; step?: number; help?: string; min?: number;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: C.mut, marginBottom: 4, letterSpacing: "0.07em", textTransform: "uppercase", fontFamily: font.mono }}>
        {label}
        {help && <span style={{ fontWeight: 400, textTransform: "none", color: "#3d4460", marginLeft: 6, fontSize: 9, letterSpacing: 0 }}>{help}</span>}
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <input type="number" value={value} min={min} step={step}
          onChange={e => onChange(parseFloat(e.target.value) || min)}
          style={{ flex: 1, padding: "8px 10px", border: `1.5px solid ${C.inputBdr}`, borderRadius: 7, fontSize: 14, fontFamily: font.mono, background: C.inputBg, color: C.text, outline: "none", transition: "border-color 0.15s" }}
          onFocus={e => e.target.style.borderColor = C.accent}
          onBlur={e => e.target.style.borderColor = C.inputBdr}
        />
        {unit && <span style={{ fontSize: 11, color: "#3d4460", fontFamily: font.mono, minWidth: 34 }}>{unit}</span>}
      </div>
    </div>
  );
}

function Sel({ label, value, onChange, options, help }: {
  label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[]; help?: string;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: C.mut, marginBottom: 4, letterSpacing: "0.07em", textTransform: "uppercase", fontFamily: font.mono }}>
        {label}
        {help && <span style={{ fontWeight: 400, textTransform: "none", color: "#3d4460", marginLeft: 6, fontSize: 9, letterSpacing: 0 }}>{help}</span>}
      </label>
      <select value={value} onChange={e => onChange(e.target.value)}
        style={{ width: "100%", padding: "8px 10px", border: `1.5px solid ${C.inputBdr}`, borderRadius: 7, fontSize: 12, fontFamily: font.mono, background: C.inputBg, color: C.text, outline: "none" }}>
        {options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </div>
  );
}

function Check({ label, checked, onChange, help }: {
  label: string; checked: boolean; onChange: (v: boolean) => void; help?: string;
}) {
  return (
    <div style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", userSelect: "none" }} onClick={() => onChange(!checked)}>
      <div style={{
        width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${checked ? C.accent : C.inputBdr}`,
        background: checked ? C.accentDim : C.inputBg, display: "flex", alignItems: "center", justifyContent: "center",
        transition: "all 0.15s", flexShrink: 0,
      }}>
        {checked && <span style={{ color: C.accent, fontSize: 11, fontWeight: 700, lineHeight: 1 }}>✓</span>}
      </div>
      <span style={{ fontSize: 11, color: C.text, fontFamily: font.mono }}>
        {label}
        {help && <span style={{ color: "#3d4460", marginLeft: 6, fontSize: 9 }}>{help}</span>}
      </span>
    </div>
  );
}

function severity(val: number, warnT: number, dangerT: number): string {
  if (val > dangerT) return "danger";
  if (val > warnT) return "warning";
  return "safe";
}

function Res({ label, value, unit, sev = "info", note, range, sub }: {
  label: string; value: string; unit?: string; sev?: string; note?: string | null; range?: string; sub?: string | null;
}) {
  const cols: Record<string, { bg: string; bdr: string; c: string }> = {
    safe: { bg: "#071410", bdr: "#16a34a20", c: C.safe },
    warning: { bg: "#15100a", bdr: "#ca8a0420", c: C.warn },
    danger: { bg: "#150808", bdr: "#dc262620", c: C.danger },
    info: { bg: "#080d15", bdr: "#2563eb18", c: C.info },
  };
  const cl = cols[sev] || cols.info;
  return (
    <div style={{ padding: "12px 14px", borderRadius: 8, background: cl.bg, border: `1px solid ${cl.bdr}`, marginBottom: 8 }}>
      <div style={{ fontSize: 9, color: cl.c, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 5, fontFamily: font.mono, opacity: .75 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: cl.c, fontFamily: font.mono, lineHeight: 1.1 }}>
        {value} <span style={{ fontSize: 12, fontWeight: 500, opacity: .5 }}>{unit}</span>
      </div>
      {range && <div style={{ fontSize: 10, color: cl.c, opacity: .4, marginTop: 4, fontFamily: font.mono }}>faixa: {range}</div>}
      {sub && <div style={{ fontSize: 10, color: cl.c, opacity: .5, marginTop: 3, fontFamily: font.mono }}>{sub}</div>}
      {note && <div style={{ fontSize: 10, color: cl.c, opacity: .6, marginTop: 4, lineHeight: 1.5 }}>{note}</div>}
    </div>
  );
}

function Section({ title, children, badge }: { title: string; children: React.ReactNode; badge?: string }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, color: C.accent, letterSpacing: "0.05em", textTransform: "uppercase", fontFamily: font.mono, marginBottom: 10, paddingBottom: 7, borderBottom: `1px solid ${C.bdr}` }}>
        {title}
        {badge && <span style={{ fontSize: 8, padding: "2px 6px", borderRadius: 4, background: `${C.purple}20`, color: C.purple, fontWeight: 600 }}>{badge}</span>}
      </div>
      {children}
    </div>
  );
}

function Warn({ text }: { text: string }) {
  return (
    <div style={{ padding: "10px 13px", background: "#140808", borderRadius: 7, border: "1px solid #dc262618", marginBottom: 10 }}>
      <span style={{ color: C.danger, fontSize: 11, lineHeight: 1.6 }}>{text}</span>
    </div>
  );
}

function InfoBox({ text, color }: { text: string; color?: string }) {
  const c = color || C.info;
  return (
    <div style={{ padding: "10px 13px", background: `${c}08`, borderRadius: 7, border: `1px solid ${c}15`, marginBottom: 10 }}>
      <span style={{ color: c, fontSize: 11, lineHeight: 1.6 }}>{text}</span>
    </div>
  );
}

function SpectrumChart({ bins, meanE, height = 100 }: { bins: SpectrumBin[]; meanE: number; height?: number }) {
  if (!bins || !bins.length) return null;
  const maxI = Math.max(...bins.map(b => b.intensity));
  if (maxI <= 0) return null;
  const W = 320, H = height, xs = W / bins.length;
  const pts = bins.map((b, i) => `${i * xs},${H - (b.intensity / maxI) * (H - 10)}`).join(" ");
  const fill = `0,${H} ${pts} ${(bins.length - 1) * xs},${H}`;
  const mx = bins.findIndex(b => b.E >= meanE) * xs;
  return (
    <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: C.mut, marginBottom: 6, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.05em" }}>Espectro filtrado</div>
      <svg viewBox={`0 0 ${W} ${H + 20}`} style={{ width: "100%", height: "auto" }}>
        <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.accent} stopOpacity={0.5} /><stop offset="100%" stopColor={C.accent} stopOpacity={0.02} /></linearGradient></defs>
        <polygon points={fill} fill="url(#sg)" />
        <polyline points={pts} fill="none" stroke={C.accent} strokeWidth="1.5" />
        {meanE > 0 && <>
          <line x1={mx} y1={0} x2={mx} y2={H} stroke={C.info} strokeWidth="1" strokeDasharray="3,3" opacity="0.6" />
          <text x={mx + 3} y={12} fill={C.info} fontSize="8" fontFamily={font.mono}>{fmt(meanE, 1)} keV</text>
        </>}
        {[0, 25, 50, 75, 100, 125, 150].map(e => {
          const idx = bins.findIndex(b => b.E >= e);
          if (idx < 0) return null;
          return <text key={e} x={idx * xs} y={H + 14} fill={C.mut} fontSize="7" fontFamily={font.mono} textAnchor="middle">{e}</text>;
        })}
      </svg>
    </div>
  );
}

function WaveformChart({ waveform, height = 80 }: { waveform: WaveformResult; height?: number }) {
  const pts = waveform.points;
  if (!pts || pts.length < 2) return null;
  const maxKV = Math.max(...pts.map(p => p.kV), 1);
  const maxT = pts[pts.length - 1].t;
  if (maxT <= 0) return null;
  const W = 320, H = height;
  const polyPts = pts.map(p => `${(p.t / maxT) * W},${H - (p.kV / maxKV) * (H - 10)}`).join(" ");
  const fill = `0,${H} ${polyPts} ${W},${H}`;
  const effY = H - (waveform.kVpEffective / maxKV) * (H - 10);
  return (
    <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 9, fontWeight: 700, color: C.mut, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.05em" }}>Forma de onda kV(t)</span>
        <span style={{ fontSize: 9, color: C.purple, fontFamily: font.mono }}>
          kVp_eff={fmt(waveform.kVpEffective, 1)} | ripple={fmt(waveform.ripplePct, 1)}%
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 10}`} style={{ width: "100%", height: "auto" }}>
        <defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.purple} stopOpacity={0.4} /><stop offset="100%" stopColor={C.purple} stopOpacity={0.02} /></linearGradient></defs>
        <polygon points={fill} fill="url(#wg)" />
        <polyline points={polyPts} fill="none" stroke={C.purple} strokeWidth="1.5" />
        <line x1={0} y1={effY} x2={W} y2={effY} stroke={C.info} strokeWidth="1" strokeDasharray="3,3" opacity="0.5" />
        <text x={W - 3} y={effY - 3} fill={C.info} fontSize="8" fontFamily={font.mono} textAnchor="end">{fmt(waveform.kVpEffective, 1)} kV eff</text>
      </svg>
    </div>
  );
}

function ScatterOrdersChart({ orders }: { orders: number[] }) {
  if (!orders || orders.length === 0) return null;
  const maxV = Math.max(...orders, 1e-20);
  return (
    <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: C.mut, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Scatter por ordem</div>
      <div style={{ display: "flex", gap: 4, alignItems: "flex-end", height: 40 }}>
        {orders.map((v, i) => {
          const h = Math.max((v / maxV) * 36, 2);
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
              <div style={{ width: "100%", height: h, background: `${C.accent}${i === 0 ? "cc" : "66"}`, borderRadius: 2 }} />
              <span style={{ fontSize: 7, color: C.mut, fontFamily: font.mono, marginTop: 2 }}>{i + 1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================
// GLOBAL TUBE STATE — React Context
// ============================================================
interface TubeState {
  kVp: number; setKvp: (v: number) => void;
  mA: number; setMa: (v: number) => void;
  gen: string; setGen: (v: string) => void;
  target: string; setTarget: (v: string) => void;
  anode: string; setAnode: (v: string) => void;
  filt: number; setFilt: (v: number) => void;
}

const TubeCtx = createContext<TubeState | null>(null);

function TubeProvider({ children }: { children: React.ReactNode }) {
  const [kVp, setKvp] = useState(70);
  const [mA, setMa] = useState(5);
  const [gen, setGen] = useState("mot_full");
  const [target, setTarget] = useState("tungsten");
  const [anode, setAnode] = useState("17");
  const [filt, setFilt] = useState(2);
  return (
    <TubeCtx.Provider value={{ kVp, setKvp, mA, setMa, gen, setGen, target, setTarget, anode, setAnode, filt, setFilt }}>
      {children}
    </TubeCtx.Provider>
  );
}

function useTube(): TubeState {
  const ctx = useContext(TubeCtx);
  if (!ctx) throw new Error("useTube must be inside TubeProvider");
  return ctx;
}

function TubeInputs() {
  const { kVp, setKvp, mA, setMa, gen, setGen, target, setTarget, anode, setAnode, filt, setFilt } = useTube();
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Num label="Tensão pico" value={kVp} onChange={setKvp} unit="kVp" step={5} min={5} help="(30–150)" />
        <Num label="Corrente" value={mA} onChange={setMa} unit="mA" step={0.5} min={0.01} help="(0.1–50)" />
      </div>
      <Sel label="Gerador / Fonte" value={gen} onChange={setGen}
        options={Object.entries(GENERATORS).map(([k, v]) => ({ v: k, l: v.label }))} help="tipo de alimentação" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Sel label="Material do alvo" value={target} onChange={setTarget}
          options={Object.entries(TARGETS).map(([k, v]) => ({ v: k, l: v.label }))} />
        <Sel label="Ângulo do anodo" value={anode} onChange={setAnode}
          options={Object.entries(ANODES).map(([k, v]) => ({ v: k, l: v.label }))} />
      </div>
      <Num label="Filtração adicionada (Al)" value={filt} onChange={setFilt} unit="mm" step={0.5} help="além do vidro (~0.5mm)" />
    </>
  );
}

// ============================================================
// TAB: DOSE
// ============================================================
function DoseTab() {
  const { kVp, mA, gen, target, anode, filt } = useTube();
  const [dist, setDist] = useState(1);
  const [scatter, setScatter] = useState(false);
  const [roomL, setRoomL] = useState(3);
  const [roomW, setRoomW] = useState(3);
  const [roomH, setRoomH] = useState(2.6);
  const [wallMat, setWallMat] = useState("concrete");
  // v6.0: Patient scatter
  const [patientScatter, setPatientScatter] = useState(false);
  const [patientField, setPatientField] = useState(100);
  const [patientThick, setPatientThick] = useState(20);
  const [patientAngle, setPatientAngle] = useState(90);
  const [patientDist, setPatientDist] = useState(1);

  const r = useMemo(() =>
    calcOutputV3({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: filt,
      distM: Math.max(dist, 0.01), scatterEnabled: scatter, roomL, roomW, roomH, wallMat,
      patientScatterEnabled: patientScatter, patientFieldCm2: patientField,
      patientThickCm: patientThick, patientAngleDeg: patientAngle, patientDistM: patientDist }),
    [kVp, mA, gen, target, anode, filt, dist, scatter, roomL, roomW, roomH, wallMat,
     patientScatter, patientField, patientThick, patientAngle, patientDist]);

  const sev = severity(r.total_uSv_h, 1, 10);

  return (
    <div>
      <InfoBox text="v6.0: Birch-Marshall + NIST XCOM + IPEM-78 + GP buildup + kV(t) temporal + scatter híbrido (radiosity+MC) + scatter paciente (Simpkin) + perfil off-axis + leakage map." />
      <Section title="Parâmetros do tubo">
        <TubeInputs />
        <Num label="Distância" value={dist} onChange={setDist} unit="m" step={0.1} min={0.01} help="do foco" />
        <Check label="Incluir scatter de sala" checked={scatter} onChange={setScatter} help="(multi-ordem radiosity)" />
        {scatter && <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <Num label="Comprimento" value={roomL} onChange={setRoomL} unit="m" step={0.5} min={0.5} />
            <Num label="Largura" value={roomW} onChange={setRoomW} unit="m" step={0.5} min={0.5} />
            <Num label="Pé-direito" value={roomH} onChange={setRoomH} unit="m" step={0.1} min={1} />
          </div>
          <Sel label="Material das paredes" value={wallMat} onChange={setWallMat}
            options={Object.entries(WALL_ALBEDO).map(([k]) => ({ v: k, l: k.charAt(0).toUpperCase() + k.slice(1) }))} />
        </>}
        <Check label="Incluir scatter do paciente" checked={patientScatter} onChange={setPatientScatter} help="(Simpkin/NCRP-147)" />
        {patientScatter && <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Num label="Campo no paciente" value={patientField} onChange={setPatientField} unit="cm²" step={10} min={1} help="área irradiada" />
            <Num label="Espessura paciente" value={patientThick} onChange={setPatientThick} unit="cm" step={1} min={5} help="(típico 15-30)" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Num label="Ângulo scatter" value={patientAngle} onChange={setPatientAngle} unit="°" step={5} min={0} help="do eixo do feixe" />
            <Num label="Dist. do paciente" value={patientDist} onChange={setPatientDist} unit="m" step={0.1} min={0.1} help="ao ponto de medição" />
          </div>
        </>}
      </Section>
      <SpectrumChart bins={r.spectrumBins} meanE={r.meanE} />
      {r.waveform && r.waveform.ripplePct > 0.1 && <WaveformChart waveform={r.waveform} />}
      {scatter && r.scatterOrders && r.scatterOrders.length > 0 && <ScatterOrdersChart orders={r.scatterOrders} />}
      <Section title="Resultados" badge="v6.0">
        <Res label={`Taxa de dose a ${fmt(dist, 1)}m`} value={fmt(r.total_uSv_h, 2)} unit="µSv/h" sev={sev}
          range={`±${fmt(r.uncertainty.total * 100, 0)}% → ${fmt(r.lo_uSv, 2)} – ${fmt(r.hi_uSv, 2)} µSv/h`}
          sub={scatter || patientScatter ? `primário: ${fmt(r.primary_uSv_h, 2)}${scatter ? ` + scatter sala: ${fmt(r.scatter_uSv_h, 2)} (${fmt(r.scatter_pct, 1)}%)` : ""}${r.patientScatter_uSv_h ? ` + scatter paciente: ${fmt(r.patientScatter_uSv_h, 2)} (${fmt(r.patientScatterPct, 1)}%)` : ""}` : null}
          note={sev === "danger" ? "PERIGO — área controlada" : sev === "warning" ? "ATENÇÃO — acima limite público" : "Abaixo do limite público"} />
        <Res label="Output a 1m (primário)" value={fmt(r.uSv_h_1m, 2)} unit="µSv/h" sev="info" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="Energia média" value={fmt(r.meanE, 1)} unit="keV" sev="info" note={`kVp eff ≈ ${fmt(r.kVpEff, 1)}`} />
          <Res label="Fator geométrico" value={fmt(r.geoFactor, 2)} unit="×" sev="info"
            note={`Ω/4π = ${fmt(ANODES[anode].solidAngleFrac, 4)}`} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="f-factor" value={fmt(r.fFactor, 2)} unit="µSv/mR" sev="info" note="espectro-ponderado" />
          <Res label="Eficiência" value={fmt(r.eta * 100, 4)} unit="%" sev="info" note={`${fmt(r.Pxray_mW, 3)} mW`} />
        </div>
        <Res label="Potência elétrica" value={fmt(r.Pelec, 1)} unit="W" sev="info"
          note={`η=${fmt(r.eta * 100, 4)}% → ${fmt(r.Pxray_mW, 3)} mW X-ray`} />
      </Section>
      <Warn text={`⚠ Incerteza ±${fmt(r.uncertainty.total * 100, 0)}% (espectro ${fmt(r.uncertainty.spectrum * 100, 0)}%, µ/ρ ${fmt(r.uncertainty.muRho * 100, 0)}%, cal. ${fmt(r.uncertainty.calibration * 100, 0)}%, geo. ${fmt(r.uncertainty.geometry * 100, 0)}%${scatter ? `, scatter ${fmt(r.uncertainty.scatter * 100, 0)}%` : ""}). Use dosímetro para validação.`} />
    </div>
  );
}

// ============================================================
// TAB: DISTANCE
// ============================================================
function DistTab() {
  const { kVp, mA, gen, target, anode, filt } = useTube();
  const [targetDose, setTargetDose] = useState(0.5);

  const r = useMemo(() => {
    const o = calcOutputV3({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: filt });
    const td = Math.max(targetDose, 0.001);
    return {
      ...o,
      dPub:   safeSqrt(safeDiv(o.uSv_h_1m, td)),
      dPubLo: safeSqrt(safeDiv(o.uSv_h_1m * o.uncLo, td)),
      dPubHi: safeSqrt(safeDiv(o.uSv_h_1m * o.uncHi, td)),
      dWork:   safeSqrt(safeDiv(o.uSv_h_1m, 10)),
      dWorkLo: safeSqrt(safeDiv(o.uSv_h_1m * o.uncLo, 10)),
      dWorkHi: safeSqrt(safeDiv(o.uSv_h_1m * o.uncHi, 10)),
    };
  }, [kVp, mA, gen, target, anode, filt, targetDose]);

  return (
    <div>
      <InfoBox text="v4.0: Distância mínima por 1/r² + calibração IPEM-78. Scatter em sala pequena: +20–40% margem." />
      <Section title="Parâmetros do tubo">
        <TubeInputs />
        <Num label="Dose alvo" value={targetDose} onChange={setTargetDose} unit="µSv/h" step={0.1} min={0.001} help="limite desejado" />
      </Section>
      <SpectrumChart bins={r.spectrumBins} meanE={r.meanE} />
      <Section title="Distância mínima" badge="v4.0">
        <Res label={`Público (≤ ${targetDose} µSv/h)`} value={fmt(r.dPub, 2)} unit="metros"
          sev={r.dPubHi > 15 ? "danger" : r.dPubHi > 5 ? "warning" : "safe"}
          range={`${fmt(r.dPubLo, 2)} – ${fmt(r.dPubHi, 2)} m`}
          note="USE o valor ALTO + margem scatter" />
        <Res label="IOE (≤ 10 µSv/h)" value={fmt(r.dWork, 2)} unit="metros" sev="info"
          range={`${fmt(r.dWorkLo, 2)} – ${fmt(r.dWorkHi, 2)} m`} />
        <Res label="Output a 1m" value={fmt(r.uSv_h_1m, 2)} unit="µSv/h" sev="info"
          sub={`geo: ${fmt(r.geoFactor, 2)}× | f: ${fmt(r.fFactor, 2)} µSv/mR`} />
      </Section>
      <Warn text="⚠ 1/r² assume fonte pontual. Salas < 12m²: margem ≥ 30%." />
    </div>
  );
}

// ============================================================
// TAB: SHIELDING
// ============================================================
function ShieldTab() {
  const { kVp, mA, gen, target, anode, filt } = useTube();
  const [mat, setMat] = useState("lead");
  const [thick, setThick] = useState(1);
  const [dist, setDist] = useState(1);
  const [goalDose, setGoalDose] = useState(0.5);
  const [broad, setBroad] = useState(true);

  const r = useMemo(() => {
    const gd = Math.max(goalDose, 0.001);
    const o = calcOutputV3({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: filt, distM: Math.max(dist, 0.01) });
    const dosePreHi = o.hi_uSv;
    const { trans, hardenedMeanE } = spectrumTransmission(o.spectrumBins, mat, thick, broad);
    const effHVL = spectrumHVL(o.spectrumBins, mat);
    const nomHVL = interpHVL(mat, o.meanE);
    const dosePost = o.total_uSv_h * trans;
    const dosePostHi = dosePreHi * trans;
    let reqThick = 0;
    if (dosePreHi > gd) {
      let lo = 0, hi = 500;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (dosePreHi * spectrumTransmission(o.spectrumBins, mat, mid, broad).trans > gd) lo = mid; else hi = mid;
      }
      reqThick = (lo + hi) / 2;
    }
    return { ...o, dosePreHi, effHVL, nomHVL, nHVL: safeDiv(thick, effHVL), trans, hardenedMeanE, dosePost, dosePostHi, reqThick };
  }, [kVp, mA, gen, target, anode, filt, mat, thick, dist, goalDose, broad]);

  const sev = severity(r.dosePostHi, 1, 10);

  return (
    <div>
      <InfoBox text="v4.0: NIST XCOM µ/ρ + beam hardening espectral + buildup factor (Berger) para feixe largo." />
      <Section title="Parâmetros do tubo"><TubeInputs /></Section>
      <Section title="Blindagem">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Sel label="Material" value={mat} onChange={setMat}
            options={Object.entries(SHIELDS).map(([k, v]) => ({ v: k, l: v.name }))} />
          <Num label="Espessura" value={thick} onChange={setThick} unit={SHIELDS[mat]?.unit} step={0.1} />
          <Num label="Distância" value={dist} onChange={setDist} unit="m" step={0.1} min={0.01} />
          <Num label="Dose alvo" value={goalDose} onChange={setGoalDose} unit="µSv/h" step={0.1} min={0.001} />
        </div>
        <Check label="Feixe largo (broad beam + buildup)" checked={broad} onChange={setBroad} help="(Berger/ANSI 6.4.3)" />
      </Section>
      <SpectrumChart bins={r.spectrumBins} meanE={r.meanE} />
      <Section title="Resultados" badge="beam hardening">
        <Res label="Dose pós-blindagem (pior caso)" value={fmt(r.dosePostHi, 3)} unit="µSv/h" sev={sev}
          note={`Trans: ${fmt(r.trans * 100, 3)}% — ~${fmt(r.nHVL, 2)} HVLs`} />
        <Res label="Dose estimada (central)" value={fmt(r.dosePost, 3)} unit="µSv/h" sev={severity(r.dosePost, 1, 10)} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="HVL calculado (espectro)" value={fmt(r.effHVL, 3)} unit={SHIELDS[mat]?.unit} sev="info"
            note={`Ē=${fmt(r.meanE, 1)} keV`} />
          <Res label="HVL nominal (tabela)" value={fmt(r.nomHVL, 3)} unit={SHIELDS[mat]?.unit} sev="info"
            note={`Δ: ${fmt((safeDiv(r.effHVL, r.nomHVL, 1) - 1) * 100, 1)}%`} />
        </div>
        <Res label="Ē após blindagem" value={fmt(r.hardenedMeanE, 1)} unit="keV" sev="info"
          note={`Antes: ${fmt(r.meanE, 1)} → hardening +${fmt(Math.max(r.hardenedMeanE - r.meanE, 0), 1)} keV`} />
        <Res label={`Espessura p/ ≤ ${goalDose} µSv/h`}
          value={r.reqThick > 0 ? fmt(r.reqThick, 2) : "0"} unit={SHIELDS[mat]?.unit}
          sev={r.reqThick > thick ? "danger" : "safe"}
          note={r.reqThick > thick ? `⚠ Faltam ${fmt(r.reqThick - thick, 2)} ${SHIELDS[mat]?.unit}` : "✓ Suficiente"} />
      </Section>
      <div style={{ padding: 12, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}` }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: C.mut, marginBottom: 8, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.05em" }}>
          Atenuação por camada — espectro-ponderada
        </div>
        {[1, 2, 3, 4, 5, 6, 8, 10].map(n => {
          const t_mm = n * r.effHVL;
          const { trans } = spectrumTransmission(r.spectrumBins, mat, t_mm, broad);
          const dose = r.dosePreHi * trans;
          const color = dose > 10 ? C.danger : dose > 1 ? C.warn : C.safe;
          return (
            <div key={n} style={{ marginBottom: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: C.mut, fontFamily: font.mono, marginBottom: 2 }}>
                <span>{n} HVL ({fmt(t_mm, 2)} {SHIELDS[mat]?.unit})</span>
                <span style={{ color }}>{fmt(dose, 2)} µSv/h</span>
              </div>
              <div style={{ height: 4, background: C.bdr, borderRadius: 2 }}>
                <div style={{ height: "100%", width: `${Math.max(Math.min(trans * 100, 100), 0.5)}%`, background: color, borderRadius: 2, transition: "width 0.3s" }} />
              </div>
            </div>
          );
        })}
        <div style={{ marginTop: 8, fontSize: 9, color: C.mut, fontFamily: font.mono, lineHeight: 1.5 }}>
          Beam hardening: HVLs subsequentes atenuam menos.
        </div>
      </div>
    </div>
  );
}

// ============================================================
// TAB: LEAKAGE (two-component model)
// ============================================================
function LeakTab() {
  const { kVp, mA, gen, target, anode, filt } = useTube();
  const [hMat, setHMat] = useState("lead");
  const [hThick, setHThick] = useState(2);
  const [dist, setDist] = useState(1);
  const [jqKey, setJqKey] = useState("good");
  const [measured, setMeasured] = useState(0);
  const [showMap, setShowMap] = useState(false);
  const [presetKey, setPresetKey] = useState<string>("");
  const tubeGeometry = presetKey ? TUBE_PRESETS[presetKey] : undefined;

  const r = useMemo(() => {
    const o = calcOutputV3({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: filt });
    const unfiltSpec = generateSpectrum(kVp, gen, target, 0);
    const unfilt = calcOutputV3({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: 0 });
    const jq = JUNCTION_QUALITY[jqKey];

    const { trans, hardenedMeanE } = spectrumTransmission(unfiltSpec.bins, hMat, hThick);
    const directLeak_mR = unfilt.mR_h_1m * trans * jq.transmissionMult;
    const structuralLeak_mR = unfilt.mR_h_1m * jq.structuralPct;
    const totalLeak_mR = directLeak_mR + structuralLeak_mR;
    const totalLeakHi_mR = totalLeak_mR * o.uncHi;

    const fF = spectrumFfactor(unfiltSpec.bins);
    const d2 = Math.max(dist * dist, 0.0001);
    const leak_uSv = totalLeak_mR * fF / d2;
    const leakHi_uSv = totalLeakHi_mR * fF / d2;

    const effHVL = spectrumHVL(unfiltSpec.bins, hMat);
    const limit_mR = 100;
    const compliant = totalLeakHi_mR <= limit_mR;

    let reqThick = 0, structuralLimited = false;
    if (!compliant) {
      const structHi = structuralLeak_mR * o.uncHi;
      if (structHi > limit_mR) {
        structuralLimited = true;
        reqThick = Infinity;
      } else {
        const directTarget = safeDiv(limit_mR, o.uncHi) - structuralLeak_mR;
        if (directTarget > 0 && unfilt.mR_h_1m > 0) {
          let lo = 0, hi = 200;
          for (let i = 0; i < 40; i++) {
            const mid = (lo + hi) / 2;
            const { trans: t } = spectrumTransmission(unfiltSpec.bins, hMat, mid);
            if (unfilt.mR_h_1m * t * jq.transmissionMult > directTarget) lo = mid; else hi = mid;
          }
          reqThick = (lo + hi) / 2;
        }
      }
    }

    return {
      ...o, totalLeak_mR, totalLeakHi_mR, directLeak_mR, structuralLeak_mR,
      leak_uSv, leakHi_uSv, effHVL, nHVL: safeDiv(hThick, effHVL),
      trans, hardenedMeanE, compliant, reqThick, structuralLimited, limit_mR,
    };
  }, [kVp, mA, gen, target, anode, filt, hMat, hThick, dist, jqKey]);

  return (
    <div>
      <InfoBox text="v7.0: Vazamento = transmissão direta + estrutural. Mapa 2D com geometria composta (multi-camada, janela Be, presets reais) ou cilíndrica clássica." />
      <Section title="Parâmetros do tubo"><TubeInputs /></Section>
      <Section title="Carcaça / Housing">
        <Sel label="Geometria do tubo" value={presetKey} onChange={setPresetKey}
          options={[
            { v: "", l: "Cilindro uniforme (manual)" },
            ...Object.entries(TUBE_PRESETS).map(([k, v]) => ({ v: k, l: v.label })),
          ]} />
        {tubeGeometry && (
          <div style={{ fontSize: 11, color: C.mut, margin: "4px 0 8px", lineHeight: 1.4 }}>
            {tubeGeometry.segments.length} segmentos, {tubeGeometry.windows.length} janela(s) Be,
            {" "}{tubeGeometry.junctions.length} junções — {tubeGeometry.totalLengthMm}mm total
          </div>
        )}
        {!tubeGeometry && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Sel label="Material" value={hMat} onChange={setHMat}
              options={Object.entries(SHIELDS).map(([k, v]) => ({ v: k, l: v.name }))} />
            <Num label="Espessura" value={hThick} onChange={setHThick} unit={SHIELDS[hMat]?.unit} step={0.1} />
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Num label="Distância" value={dist} onChange={setDist} unit="m" step={0.1} min={0.01} />
          <Sel label="Qualidade das juntas" value={jqKey} onChange={setJqKey}
            options={Object.entries(JUNCTION_QUALITY).map(([k, v]) => ({ v: k, l: v.label }))} />
        </div>
        <Num label="Dose medida" value={measured} onChange={setMeasured} unit="µSv/h" step={0.1} help="(se tiver)" />
      </Section>
      <Section title="Resultados" badge="2 componentes">
        <Res label="Vazamento total a 1m (pior caso)" value={fmt(r.totalLeakHi_mR, 2)} unit="mR/h"
          sev={r.compliant ? "safe" : "danger"}
          sub={`Direto: ${fmt(r.directLeak_mR, 2)} + Estrutural: ${fmt(r.structuralLeak_mR, 2)} mR/h`}
          note={r.compliant ? `✓ < ${r.limit_mR} mR/h`
            : r.structuralLimited ? "✗ Componente estrutural excede limite — corrigir geometria/soldas"
            : `✗ Precisa ${fmt(r.reqThick, 2)} ${SHIELDS[hMat]?.unit} total`} />
        <Res label={`Dose a ${fmt(dist, 1)}m (pior caso)`} value={fmt(r.leakHi_uSv, 3)} unit="µSv/h"
          sev={severity(r.leakHi_uSv, 1, 10)} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="HVL efetivo" value={fmt(r.effHVL, 3)} unit={SHIELDS[hMat]?.unit} sev="info"
            note={`~${fmt(r.nHVL, 2)} HVLs`} />
          <Res label="Ē pós-carcaça" value={fmt(r.hardenedMeanE, 1)} unit="keV" sev="info" />
        </div>
        {measured > 0 && (
          <Res label="Medido vs modelo" value={fmt(measured, 3)} unit="µSv/h"
            sev={severity(measured, 1, 10)}
            note={`Modelo: ${fmt(r.leak_uSv, 3)} — ratio: ${fmt(safeDiv(measured, r.leak_uSv), 2)}×`} />
        )}
      </Section>
      <Check label="Distribuição espacial de vazamento" checked={showMap} onChange={setShowMap} help="(mapa 2D)" />
      {showMap && <LeakageMapSection kVp={kVp} mA={mA} gen={gen} target={target} anode={anode} filt={filt} hMat={hMat} hThick={hThick} jqKey={jqKey} tubeGeometry={tubeGeometry} />}
      <Warn text="⚠ Componente estrutural = maior incógnita em setup caseiro. Frestas de 0.3mm criam streaming. Escaneie toda a superfície." />
    </div>
  );
}

function LeakageMapSection({ kVp, mA, gen, target, anode, filt, hMat, hThick, jqKey, tubeGeometry }: {
  kVp: number; mA: number; gen: string; target: string; anode: string; filt: number;
  hMat: string; hThick: number; jqKey: string; tubeGeometry?: TubeGeometryPreset;
}) {
  const mapResult = useMemo(() =>
    calcLeakageMap({ kVpPeak: kVp, mA, gen, target, anode, filtMmAl: filt,
      housingMat: hMat, housingThickMm: hThick, junctionQuality: jqKey, tubeGeometry }),
    [kVp, mA, gen, target, anode, filt, hMat, hThick, jqKey, tubeGeometry]);

  const maxLeak = Math.max(mapResult.maxLeakage_mR_h, 0.001);

  // Heatmap color (reuse pattern from ProfileTab)
  const heatColor = (val: number): string => {
    const t = Math.max(0, Math.min(1, val));
    if (t < 0.5) {
      const s = t * 2;
      return `rgb(${Math.round(s * 100)},${Math.round(50 + s * 205)},${Math.round(200 - s * 150)})`;
    }
    const s = (t - 0.5) * 2;
    return `rgb(${Math.round(100 + s * 155)},${Math.round(255 - s * 180)},${Math.round(50 - s * 50)})`;
  };

  // 2D unwrapped projection: theta (Y) × phi (X)
  const gridRes = 15;
  const nTheta = Math.floor(150 / gridRes); // 15°-165°
  const nPhi = Math.floor(360 / gridRes);
  const cellW = 300 / nPhi;
  const cellH = 120 / nTheta;

  // 1D cross-section at theta=90° (equatorial plane)
  const equatorial = mapResult.points.filter(p => p.thetaDeg === 90);
  const maxEq = Math.max(...equatorial.map(p => p.leakage_mR_h), 0.001);

  return (
    <Section title="Distribuição espacial" badge="v6.0">
      <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ fontSize: 9, color: C.warn, fontFamily: font.mono, fontWeight: 700 }}>Anodo (0°)</span>
          <span style={{ fontSize: 9, color: C.mut, fontFamily: font.mono }}>Leakage θ×φ (mR/h)</span>
          <span style={{ fontSize: 9, color: C.info, fontFamily: font.mono, fontWeight: 700 }}>Catodo (180°)</span>
        </div>
        <svg viewBox={`0 0 ${nPhi * cellW} ${nTheta * cellH}`} style={{ width: "100%", height: "auto", borderRadius: 4 }}>
          {mapResult.points.map((p, i) => {
            const ix = Math.floor((p.phiDeg) / gridRes);
            const iy = Math.floor((p.thetaDeg - gridRes) / gridRes);
            if (ix < 0 || iy < 0 || ix >= nPhi || iy >= nTheta) return null;
            return (
              <rect key={i} x={ix * cellW} y={iy * cellH} width={cellW} height={cellH}
                fill={heatColor(p.leakage_mR_h / maxLeak)} />
            );
          })}
          {/* Hotspot markers */}
          {mapResult.hotspots.map((p, i) => {
            const ix = Math.floor((p.phiDeg) / gridRes);
            const iy = Math.floor((p.thetaDeg - gridRes) / gridRes);
            return (
              <circle key={`h${i}`} cx={ix * cellW + cellW / 2} cy={iy * cellH + cellH / 2}
                r={3} fill="none" stroke={C.danger} strokeWidth="1.5" />
            );
          })}
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 7, color: C.mut, fontFamily: font.mono }}>
          <span>φ=0° (anodo)</span>
          <span>90°</span>
          <span>180° (catodo)</span>
          <span>270°</span>
          <span>360°</span>
        </div>
        <div style={{ textAlign: "center", fontSize: 7, color: C.mut, fontFamily: font.mono, marginTop: 2 }}>
          Y: θ (eixo tubo 0°→perpendicular 90°→oposto 180°)
        </div>
      </div>

      {/* 1D equatorial cross-section */}
      {equatorial.length > 1 && (
        <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.mut, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Perfil equatorial (θ=90°)</div>
          <svg viewBox="0 0 300 60" style={{ width: "100%", height: "auto" }}>
            <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.warn} stopOpacity={0.4} /><stop offset="100%" stopColor={C.warn} stopOpacity={0.02} /></linearGradient></defs>
            {(() => {
              const pts = equatorial.map((p, i) => `${(i / (equatorial.length - 1)) * 300},${60 - (p.leakage_mR_h / maxEq) * 50}`).join(" ");
              return <>
                <polygon points={`0,60 ${pts} 300,60`} fill="url(#lg)" />
                <polyline points={pts} fill="none" stroke={C.warn} strokeWidth="1.5" />
              </>;
            })()}
            {/* IEC limit line */}
            {mapResult.limit_mR_h < maxEq && (
              <line x1={0} y1={60 - (mapResult.limit_mR_h / maxEq) * 50} x2={300} y2={60 - (mapResult.limit_mR_h / maxEq) * 50}
                stroke={C.danger} strokeWidth="1" strokeDasharray="3,3" opacity="0.6" />
            )}
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 7, color: C.mut, fontFamily: font.mono }}>
            <span>Anodo</span><span>90°</span><span>Catodo</span><span>270°</span><span>360°</span>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Res label="Max leakage" value={fmt(mapResult.maxLeakage_mR_h, 2)} unit="mR/h"
          sev={mapResult.compliant ? "safe" : "danger"}
          note={mapResult.compliant ? "✓ Compliant IEC 60601" : "✗ Excede 100 mR/h"} />
        <Res label="Avg leakage" value={fmt(mapResult.avgLeakage_mR_h, 2)} unit="mR/h" sev="info" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Res label="Lado anodo" value={fmt(mapResult.anodeEndAvg_mR_h, 2)} unit="mR/h" sev="info" note="média" />
        <Res label="Lado catodo" value={fmt(mapResult.cathodeEndAvg_mR_h, 2)} unit="mR/h" sev="info" note="média" />
      </div>
      {mapResult.hotspots.length > 0 && (
        <Warn text={`⚠ ${mapResult.hotspots.length} ponto(s) acima de ${mapResult.limit_mR_h} mR/h — verificar juntas e portas.`} />
      )}
    </Section>
  );
}

// ============================================================
// TAB: MODEL
// ============================================================
function ModelTab() {
  const validation = useMemo(() => runValidation(), []);

  return (
    <div>
      <Section title="Modelo Físico">
        <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
          {[
            { tag: "ESPECTRO", color: C.accent, text: "Kramers modificado I(E) ∝ Z·(kV-E)/E^1.5 com auto-absorção no alvo via µ/ρ física (Birch-Marshall 1979, Tucker-Barnes 1991)." },
            { tag: "µ/ρ NIST", color: C.purple, text: "Dados NIST XCOM (Hubbell & Seltzer 2004) para 9 materiais com bordas de absorção K/L. µ_en/ρ para ar e tecido ICRU-44." },
            { tag: "CALIBRAÇÃO", color: C.info, text: "Output ancorado em IPEM Report 78 (Cranley 1997). Razão espectral contra referência W/80kVp/2.5mmAl → 7.0 mR/mAs@1m." },
            { tag: "f-FACTOR", color: C.warn, text: "Rigoroso: (µ_en/ρ)_tecido / (µ_en/ρ)_ar × 8.77, ponderado pelo espectro. Dados NIST para tecido ICRU-44 e ar." },
            { tag: "BUILDUP", color: C.safe, text: "GP fitting (Harima 1993 / ANSI 6.4.3) — 5 parâmetros, preciso até 10 MFP (±3-5%). Berger como fallback." },
            { tag: "GERADOR", color: C.purple, text: "Síntese temporal kV(t) com regulação de carga (Child-Langmuir). Waveform realista para cada tipo de gerador." },
            { tag: "PERFIL", color: "#f472b6", text: "Heel effect 2D (Dixon-Ekstrand 1978) + obliquidade cos³θ. Variação espacial de intensidade e espectro." },
            { tag: "SCATTER", color: "#fb923c", text: "Híbrido radiosity + Monte Carlo (forced detection, Klein-Nishina sampling, 3000 fótons). Radiosity instantâneo, MC refina." },
            { tag: "PACIENTE", color: "#a78bfa", text: "Scatter do corpo (Simpkin 1996, NCRP-147). SPR por campo, ângulo, espessura. Compton shift + atenuação em tecido." },
            { tag: "LEAKAGE", color: "#f97316", text: "Distribuição espacial: geometria cilíndrica + heel + junções/portas (Gaussianas). Mapa 2D θ×φ com hotspots." },
            { tag: "INCERTEZA", color: C.danger, text: "Componentizado: espectro ±5%, µ/ρ ±3%, calibração ±10%, geometria ±3-5%, scatter ±5-12%. RSS → ±10–15% típico." },
          ].map((item, i) => (
            <div key={i} style={{ padding: "10px 12px", background: C.card, borderRadius: 7, border: `1px solid ${C.bdr}` }}>
              <span style={{ fontSize: 8, fontWeight: 800, color: item.color, fontFamily: font.mono, letterSpacing: "0.06em" }}>{item.tag}</span>
              <div style={{ fontSize: 11, color: C.text, marginTop: 4, lineHeight: 1.6, fontFamily: font.sans }}>{item.text}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12, color: C.text, lineHeight: 1.8, fontFamily: font.sans }}>
        </div>
        <div style={{ padding: 14, background: `${C.info}10`, borderRadius: 8, border: `1px solid ${C.info}30`, marginTop: 10, marginBottom: 14 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.info, fontFamily: font.mono, letterSpacing: "0.06em", marginBottom: 6 }}>
            MODELO CALIBRADO — IPEM-78 / BJR-25
          </div>
          <div style={{ fontSize: 11, color: C.text, lineHeight: 1.7, fontFamily: font.sans }}>
            Dados NIST XCOM com calibração ancorada em publicações de referência (IPEM Report 78, BJR Supplement 25).
            Incerteza estimada <strong style={{ color: C.info }}>±12–15%</strong> para condições padrão (sem scatter).
            Para decisões de proteção radiológica, valide com dosimetria real supervisionada por profissional qualificado.
          </div>
        </div>
      </Section>

      <Section title="Validação — IPEM-78 / BJR-25" badge="v5.0">
        <div style={{ borderRadius: 8, overflow: "hidden", border: `1px solid ${C.bdr}`, fontFamily: font.mono, fontSize: 10, marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: `${C.accent}10` }}>
                {["kVp", "Ref mR/mAs", "Modelo", "Erro %", "Ref HVL", "Mod HVL", "Δ HVL"].map(h => (
                  <th key={h} style={{ padding: "6px 8px", textAlign: "right", fontSize: 8, textTransform: "uppercase", letterSpacing: "0.04em", color: C.accent, borderBottom: `1px solid ${C.bdr}`, fontWeight: 700 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {validation.map((v, i) => {
                const errColor = Math.abs(v.errorPct) <= 15 ? C.safe : Math.abs(v.errorPct) <= 25 ? C.warn : C.danger;
                const hvlColor = v.hvlErrorPct != null ? (Math.abs(v.hvlErrorPct) <= 10 ? C.safe : Math.abs(v.hvlErrorPct) <= 20 ? C.warn : C.danger) : C.mut;
                return (
                  <tr key={i} style={{ background: i % 2 ? C.card : "transparent" }}>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: C.text, fontWeight: 600 }}>{v.kVp}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: C.mut }}>{fmt(v.refOutput, 1)}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: C.text }}>{fmt(v.modelOutput, 2)}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: errColor, fontWeight: 700 }}>{fmt(v.errorPct, 1)}%</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: C.mut }}>{v.refHVL != null ? fmt(v.refHVL, 1) : "—"}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: C.text }}>{fmt(v.modelHVL, 2)}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", color: hvlColor, fontWeight: 700 }}>{v.hvlErrorPct != null ? `${fmt(v.hvlErrorPct, 1)}%` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <InfoBox text="W target, 17° anode, DC constante, 2.5mm Al total (0.5 inerente + 2.0 adicionado). Verde: ≤15%, amarelo: ≤25%, vermelho: >25%." color={C.mut} />
      </Section>

      <Section title="Limites regulamentares">
        <div style={{ borderRadius: 8, overflow: "hidden", border: `1px solid ${C.bdr}`, fontFamily: font.mono, fontSize: 11 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: `${C.accent}10` }}>
                {["Categoria", "Anual", "Taxa", "Norma"].map(h => (
                  <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.05em", color: C.accent, borderBottom: `1px solid ${C.bdr}`, fontWeight: 700 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DOSE_LIMITS_TABLE.map((row, i) => (
                <tr key={i} style={{ background: i % 2 ? C.card : "transparent" }}>
                  <td style={{ padding: "6px 10px", color: C.text, fontWeight: 600 }}>{row.cat}</td>
                  <td style={{ padding: "6px 10px", color: C.mut }}>{row.annual}</td>
                  <td style={{ padding: "6px 10px", color: C.mut }}>{row.rate}</td>
                  <td style={{ padding: "6px 10px", color: C.mut, fontSize: 10 }}>{row.norm}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Referências">
        <div style={{ padding: 12, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}` }}>
          {[
            "NIST XCOM: Photon Cross Sections Database (Hubbell & Seltzer 2004)",
            "IPEM Report 78: Catalogue of Diagnostic X-ray Spectra (Cranley 1997)",
            "BJR Supplement 25: Central Axis Depth Dose Data",
            "Birch & Marshall: Phys Med Biol 24(3):505, 1979",
            "ANSI/ANS-6.4.3: Buildup Factors for Point Isotropic Sources",
            "Harima Y: Buildup Factor Calculations/Applications, Rad Phys Chem 41(4/5), 1993",
            "Dixon RL, Ekstrand KE: Gold/silicon surface barrier detector, Med Phys 5(6), 1978",
            "Klein-Nishina: Compton scattering differential cross-section",
            "ICRU Report 44: Tissue Substitutes (4-component tissue)",
            "CNEN NN 3.01 / ANVISA RDC 611/2022 (limites brasileiros)",
          ].map((s, i) => (
            <div key={i} style={{ padding: "5px 0", fontSize: 11, color: C.mut, borderBottom: i < 6 ? `1px solid ${C.bdr}` : "none", fontFamily: font.mono, lineHeight: 1.5 }}>{s}</div>
          ))}
        </div>
      </Section>

      <Section title="Conversões">
        <div style={{ padding: 12, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}` }}>
          {[
            "1 R = 8.77 mGy (ar) — definição exata",
            "1 mR ≈ 9.3–9.7 µSv (diagnóstico, f-factor espectral)",
            "1 Sv = 1000 mSv = 10⁶ µSv",
            "Fundo natural ≈ 2.4 mSv/ano (UNSCEAR)",
            "Rx tórax ≈ 0.02 mSv | TC abdome ≈ 8–10 mSv",
          ].map((s, i) => (
            <div key={i} style={{ padding: "5px 0", fontSize: 11, color: C.mut, borderBottom: i < 4 ? `1px solid ${C.bdr}` : "none", fontFamily: font.mono, lineHeight: 1.5 }}>{s}</div>
          ))}
        </div>
      </Section>
      <Warn text="⚠ Modelo analítico calibrado (IPEM-78), não validado experimentalmente. Operação real exige dosímetros + supervisor qualificado. CNEN NN 3.01, ANVISA RDC 611/2022." />
    </div>
  );
}

// ============================================================
// TAB: PROFILE (Beam Off-Axis)
// ============================================================
function ProfileTab() {
  const { kVp, gen, target, anode, filt } = useTube();
  const [fieldX, setFieldX] = useState(10);
  const [fieldY, setFieldY] = useState(10);
  const [sid, setSid] = useState(100);

  const profile = useMemo(() =>
    calcBeamProfile({ kVpPeak: kVp, gen, target, anode, filtMmAl: filt, fieldXcm: fieldX, fieldYcm: fieldY, sidCm: sid }),
    [kVp, gen, target, anode, filt, fieldX, fieldY, sid]);

  // Heatmap: 11x11 grid
  const N = 11;
  const cellW = 280 / N;
  const cellH = 280 / N;

  // Color interpolation for heatmap
  const heatColor = (val: number): string => {
    const t = Math.max(0, Math.min(1, val));
    // Blue (cold) → Green → Yellow → Red (hot)
    if (t < 0.5) {
      const s = t * 2;
      const r = Math.round(0 + s * 100);
      const g = Math.round(50 + s * 205);
      const b = Math.round(200 - s * 150);
      return `rgb(${r},${g},${b})`;
    }
    const s = (t - 0.5) * 2;
    const r = Math.round(100 + s * 155);
    const g = Math.round(255 - s * 180);
    const b = Math.round(50 - s * 50);
    return `rgb(${r},${g},${b})`;
  };

  // 1D profile (y=0 cross-section)
  const crossSection = profile.points.filter((_, i) => Math.floor(i / N) === Math.floor(N / 2));
  const maxCS = Math.max(...crossSection.map(p => p.relativeIntensity), 0.001);

  return (
    <div>
      <InfoBox text="Perfil 2D do feixe com heel effect (Dixon-Ekstrand) e obliquidade cos³θ. x positivo = lado do cátodo (mais intenso)." />
      <Section title="Parâmetros do tubo">
        <TubeInputs />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <Num label="Campo X" value={fieldX} onChange={setFieldX} unit="cm" step={1} min={1} help="ânodo-cátodo" />
          <Num label="Campo Y" value={fieldY} onChange={setFieldY} unit="cm" step={1} min={1} help="perpendicular" />
          <Num label="SID" value={sid} onChange={setSid} unit="cm" step={10} min={10} help="foco-imagem" />
        </div>
      </Section>

      <Section title="Mapa de intensidade" badge="2D">
        <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 9, color: "#f472b6", fontFamily: font.mono }}>Anodo</span>
            <span style={{ fontSize: 9, color: "#f472b6", fontFamily: font.mono }}>Catodo</span>
          </div>
          <svg viewBox={`0 0 ${N * cellW} ${N * cellH}`} style={{ width: "100%", height: "auto", borderRadius: 4 }}>
            {profile.points.map((p, i) => {
              const ix = i % N;
              const iy = Math.floor(i / N);
              return (
                <rect key={i} x={iy * cellW} y={ix * cellH} width={cellW} height={cellH}
                  fill={heatColor(p.relativeIntensity / Math.max(profile.maxIntensity, 0.001))} />
              );
            })}
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 8, color: C.mut, fontFamily: font.mono }}>
            <span>-{fmt(fieldX / 2, 0)} cm</span>
            <span>0</span>
            <span>+{fmt(fieldX / 2, 0)} cm</span>
          </div>
        </div>
      </Section>

      <Section title="Perfil ânodo-cátodo" badge="1D">
        <div style={{ padding: 10, background: C.card, borderRadius: 8, border: `1px solid ${C.bdr}`, marginBottom: 10 }}>
          <svg viewBox={`0 0 300 80`} style={{ width: "100%", height: "auto" }}>
            <defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f472b6" stopOpacity={0.4} /><stop offset="100%" stopColor="#f472b6" stopOpacity={0.02} /></linearGradient></defs>
            {crossSection.length > 1 && (() => {
              const pts = crossSection.map((p, i) => `${(i / (crossSection.length - 1)) * 300},${80 - (p.relativeIntensity / maxCS) * 70}`).join(" ");
              const fill = `0,80 ${pts} 300,80`;
              return <>
                <polygon points={fill} fill="url(#pg)" />
                <polyline points={pts} fill="none" stroke="#f472b6" strokeWidth="1.5" />
              </>;
            })()}
            <line x1={150} y1={0} x2={150} y2={80} stroke={C.mut} strokeWidth="0.5" strokeDasharray="2,2" />
            <text x={5} y={75} fill={C.mut} fontSize="7" fontFamily={font.mono}>Anodo</text>
            <text x={270} y={75} fill={C.mut} fontSize="7" fontFamily={font.mono}>Catodo</text>
          </svg>
        </div>
      </Section>

      <Section title="Resultados">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="Uniformidade" value={fmt(profile.uniformityPct, 1)} unit="%" sev={profile.uniformityPct > 30 ? "warning" : "safe"}
            note="(max-min)/avg" />
          <Res label="Razão cátodo/ânodo" value={fmt(safeDiv(profile.cathodeSideIntensity, profile.anodeSideIntensity), 2)} unit="×" sev="info"
            note="heel effect" />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Res label="E média (ânodo)" value={fmt(profile.anodeSideMeanE, 1)} unit="keV" sev="info" note="feixe mais duro" />
          <Res label="E média (cátodo)" value={fmt(profile.cathodeSideMeanE, 1)} unit="keV" sev="info" note="feixe mais mole" />
        </div>
        <Res label="Intensidade média" value={fmt(profile.avgIntensity, 3)} unit="rel." sev="info"
          sub={`min: ${fmt(profile.minIntensity, 3)} | max: ${fmt(profile.maxIntensity, 3)}`} />
      </Section>
      <InfoBox text="O heel effect causa intensidade maior no lado do cátodo e feixe mais duro (mais filtrado) no lado do ânodo. Em ângulos de ânodo pequenos (10-15°), o efeito é mais pronunciado." />
    </div>
  );
}

// ============================================================
// MAIN
// ============================================================
const TABS = [
  { id: "dose", icon: "☢", label: "Dose" },
  { id: "distance", icon: "📏", label: "Distância" },
  { id: "shield", icon: "🛡", label: "Blindagem" },
  { id: "leak", icon: "⚠", label: "Vazamento" },
  { id: "profile", icon: "📐", label: "Perfil" },
  { id: "model", icon: "📋", label: "Modelo" },
];

export default function RadCalc() {
  const [tab, setTab] = useState("dose");
  const Comp = { dose: DoseTab, distance: DistTab, shield: ShieldTab, leak: LeakTab, profile: ProfileTab, model: ModelTab }[tab] as React.FC;
  return (
    <TubeProvider>
      <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: font.sans }}>
        <div style={{ padding: "20px 18px 14px", borderBottom: `1px solid ${C.bdr}`, background: `linear-gradient(180deg, ${C.card2}, ${C.bg})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: `${C.accent}12`, border: `1px solid ${C.accent}25`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>☢</div>
            <div>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800, fontFamily: font.mono, background: `linear-gradient(90deg, ${C.accent}, ${C.danger})`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                RadCalc v6.0
              </h1>
              <p style={{ margin: 0, fontSize: 9, color: C.mut, fontFamily: font.mono, letterSpacing: "0.04em" }}>
                MC scatter • patient scatter • leakage map • GP buildup • kV(t)
              </p>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", overflowX: "auto", borderBottom: `1px solid ${C.bdr}`, background: C.card, scrollbarWidth: "none" }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{
              flex: "0 0 auto", padding: "10px 14px", background: "none", border: "none", cursor: "pointer",
              borderBottom: tab === t.id ? `2px solid ${C.accent}` : "2px solid transparent",
              color: tab === t.id ? C.accent : C.mut, fontSize: 11, fontWeight: tab === t.id ? 700 : 500,
              fontFamily: font.mono, whiteSpace: "nowrap", transition: "all 0.2s",
            }}>
              <span style={{ marginRight: 4 }}>{t.icon}</span>{t.label}
            </button>
          ))}
        </div>
        <div style={{ padding: "16px 16px 40px" }}><Comp /></div>
      </div>
    </TubeProvider>
  );
}
