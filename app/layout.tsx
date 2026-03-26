import "./globals.css";

export const metadata = {
  title: "RadCalc v4.0 — Calculadora de Dose Radiológica",
  description: "Birch-Marshall • NIST XCOM • IPEM-78 • buildup • f(µ_en/ρ)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
