import { useState, useMemo } from "react";
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine,
  ResponsiveContainer, Legend
} from "recharts";

// ── DCA + Economics Engine ────────────────────────────────────
function modifiedHyperbolicRate(t, qi, Di, b, Dmin) {
  const tSwitch = (Di / Dmin - 1) / (b * Di);
  if (t <= tSwitch) {
    return qi / Math.pow(1 + b * Di * t, 1 / b);
  } else {
    const qSwitch = qi / Math.pow(1 + b * Di * tSwitch, 1 / b);
    return qSwitch * Math.exp(-Dmin * (t - tSwitch));
  }
}

function calcEconomics({ oilPrice, royalty, workingInt, loe, severanceTax, discountRate, capex, qEconLimit }) {
  // DCA parameters — fixed Wolfcamp A well
  const qi = 800, Di = 0.08, b = 1.3, Dmin = 0.008;
  const monthlyDiscount = Math.pow(1 + discountRate, 1 / 12) - 1;

  let npv = -capex;
  let cumCF = -capex;
  let payoutMonth = null;
  const rows = [];

  for (let t = 1; t <= 120; t++) {
    const qDay = modifiedHyperbolicRate(t, qi, Di, b, Dmin);
    if (qDay < qEconLimit) break;

    const prodBbl = qDay * 30.44;
    const grossRev = prodBbl * oilPrice;
    const netRev = grossRev * workingInt * (1 - royalty);
    const sevTax = grossRev * severanceTax;
    const loeCost = prodBbl * workingInt * loe;
    const netCF = netRev - sevTax - loeCost;
    const discFactor = 1 / Math.pow(1 + monthlyDiscount, t);
    const npvContrib = netCF * discFactor;

    npv += npvContrib;
    cumCF += netCF;
    if (cumCF >= 0 && payoutMonth === null) payoutMonth = t;

    rows.push({
      month: t,
      rate: Math.round(qDay),
      prod: Math.round(prodBbl),
      netCF: netCF / 1e6,
      cumCF: cumCF / 1e6,
      npvContrib: npvContrib / 1e6,
      grossRev: grossRev / 1e6,
    });
  }

  const eur = rows.reduce((acc, r) => acc + r.prod, 0) / 1e6; // MMbbl
  return { npv, payoutMonth, eur, rows };
}

// ── Slider Component ──────────────────────────────────────────
function Slider({ label, value, min, max, step, format, onChange, color = "#0ea5e9" }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: "#94a3b8", fontFamily: "monospace", letterSpacing: "0.05em" }}>
          {label}
        </span>
        <span style={{ fontSize: 13, color: "#f1f5f9", fontWeight: 700, fontFamily: "monospace" }}>
          {format(value)}
        </span>
      </div>
      <div style={{ position: "relative", height: 6, background: "#1e293b", borderRadius: 3 }}>
        <div style={{
          position: "absolute", left: 0, top: 0,
          width: `${pct}%`, height: "100%",
          background: color, borderRadius: 3,
          transition: "width 0.1s"
        }} />
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
          style={{
            position: "absolute", top: -5, left: 0, width: "100%",
            opacity: 0, cursor: "pointer", height: 16, margin: 0
          }}
        />
      </div>
    </div>
  );
}

// ── KPI Card ──────────────────────────────────────────────────
function KPICard({ label, value, unit, sub, positive, highlight }) {
  const color = highlight ? "#f59e0b" : positive === true ? "#22c55e" : positive === false ? "#ef4444" : "#0ea5e9";
  return (
    <div style={{
      background: "#0f172a", border: `1px solid ${color}22`,
      borderRadius: 8, padding: "14px 16px",
      borderLeft: `3px solid ${color}`
    }}>
      <div style={{ fontSize: 10, color: "#64748b", fontFamily: "monospace", letterSpacing: "0.08em", marginBottom: 4 }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <span style={{ fontSize: 22, fontWeight: 800, color, fontFamily: "monospace" }}>{value}</span>
        <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>{unit}</span>
      </div>
      {sub && <div style={{ fontSize: 10, color: "#475569", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ── Custom Tooltip ────────────────────────────────────────────
function CustomTooltip({ active, payload, label, prefix = "", suffix = "" }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "#0f172a", border: "1px solid #1e293b",
      borderRadius: 6, padding: "8px 12px", fontSize: 11, fontFamily: "monospace"
    }}>
      <div style={{ color: "#64748b", marginBottom: 4 }}>Month {label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}: {prefix}{typeof p.value === "number" ? p.value.toFixed(2) : p.value}{suffix}
        </div>
      ))}
    </div>
  );
}

// ── Sensitivity Table ─────────────────────────────────────────
function SensitivityTable({ base, params, calcFn }) {
  const scenarios = [-30, -20, -10, 0, 10, 20, 30];
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "monospace" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #1e293b" }}>
            <th style={{ textAlign: "left", padding: "6px 8px", color: "#64748b" }}>Parameter</th>
            {scenarios.map(s => (
              <th key={s} style={{
                textAlign: "center", padding: "6px 8px",
                color: s === 0 ? "#f1f5f9" : s < 0 ? "#ef4444" : "#22c55e",
                fontWeight: s === 0 ? 800 : 400
              }}>
                {s > 0 ? "+" : ""}{s}%
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {params.map(({ key, label, baseVal }) => (
            <tr key={key} style={{ borderBottom: "1px solid #0f172a" }}>
              <td style={{ padding: "6px 8px", color: "#94a3b8" }}>{label}</td>
              {scenarios.map(s => {
                const newParams = { ...base, [key]: baseVal * (1 + s / 100) };
                const { npv } = calcFn(newParams);
                const npvM = (npv / 1e6).toFixed(1);
                const isBase = s === 0;
                const isPos = npv > 0;
                return (
                  <td key={s} style={{
                    textAlign: "center", padding: "6px 8px",
                    color: isBase ? "#f59e0b" : isPos ? "#22c55e" : "#ef4444",
                    fontWeight: isBase ? 800 : 400,
                    background: isBase ? "#1e293b44" : "transparent"
                  }}>
                    ${npvM}M
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────
export default function WellEconomicsDashboard() {
  const [oilPrice, setOilPrice] = useState(75);
  const [royalty, setRoyalty] = useState(0.25);
  const [workingInt, setWorkingInt] = useState(0.75);
  const [loe, setLoe] = useState(15);
  const [severanceTax, setSeveranceTax] = useState(0.046);
  const [discountRate, setDiscountRate] = useState(0.10);
  const [capex, setCapex] = useState(8.0);
  const [qEconLimit, setQEconLimit] = useState(20);
  const [activeTab, setActiveTab] = useState("cashflow");

  const params = useMemo(() => ({
    oilPrice, royalty, workingInt, loe, severanceTax,
    discountRate, capex: capex * 1e6, qEconLimit
  }), [oilPrice, royalty, workingInt, loe, severanceTax, discountRate, capex, qEconLimit]);

  const { npv, payoutMonth, eur, rows } = useMemo(() => calcEconomics(params), [params]);

  const npvM = (npv / 1e6).toFixed(2);
  const isProfit = npv > 0;

  const sensitivityParams = [
    { key: "oilPrice", label: "Oil Price", baseVal: oilPrice },
    { key: "capex", label: "CAPEX ($M)", baseVal: capex * 1e6 },
    { key: "loe", label: "LOE ($/bbl)", baseVal: loe },
    { key: "royalty", label: "Royalty", baseVal: royalty },
    { key: "discountRate", label: "Discount Rate", baseVal: discountRate },
  ];

  const tabs = [
    { id: "cashflow", label: "CASH FLOW" },
    { id: "production", label: "PRODUCTION" },
    { id: "sensitivity", label: "SENSITIVITY" },
  ];

  return (
    <div style={{
      background: "#020617", minHeight: "100vh", color: "#f1f5f9",
      fontFamily: "'Inter', system-ui, sans-serif", padding: 0
    }}>
      {/* Header */}
      <div style={{
        background: "linear-gradient(135deg, #0f172a 0%, #0c1628 100%)",
        borderBottom: "1px solid #1e293b", padding: "16px 24px"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 2 }}>
          <div style={{
            width: 8, height: 8, borderRadius: "50%",
            background: isProfit ? "#22c55e" : "#ef4444",
            boxShadow: `0 0 8px ${isProfit ? "#22c55e" : "#ef4444"}`
          }} />
          <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace", letterSpacing: "0.1em" }}>
            WOLFCAMP A · MIDLAND BASIN · PERMIAN
          </span>
        </div>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#f1f5f9", letterSpacing: "-0.02em" }}>
          Well Economics Dashboard
        </h1>
        <p style={{ margin: "2px 0 0", fontSize: 11, color: "#475569" }}>
          DCA-based DCF model · Modified Hyperbolic (b=1.3) · P50 forecast
        </p>
      </div>

      <div style={{ display: "flex", gap: 0, height: "calc(100vh - 80px)" }}>

        {/* Left Panel — Controls */}
        <div style={{
          width: 240, background: "#0a1628",
          borderRight: "1px solid #1e293b",
          padding: 16, overflowY: "auto", flexShrink: 0
        }}>
          <div style={{ fontSize: 10, color: "#475569", fontFamily: "monospace",
            letterSpacing: "0.1em", marginBottom: 16, paddingBottom: 8,
            borderBottom: "1px solid #1e293b" }}>
            ECONOMIC PARAMETERS
          </div>

          <Slider label="OIL PRICE ($/bbl)" value={oilPrice} min={30} max={150} step={1}
            format={v => `$${v}`} onChange={setOilPrice} color="#f59e0b" />
          <Slider label="CAPEX ($M)" value={capex} min={3} max={20} step={0.5}
            format={v => `$${v}M`} onChange={setCapex} color="#0ea5e9" />
          <Slider label="LOE ($/bbl)" value={loe} min={5} max={40} step={0.5}
            format={v => `$${v}`} onChange={setLoe} color="#0ea5e9" />
          <Slider label="ROYALTY" value={royalty} min={0.10} max={0.35} step={0.005}
            format={v => `${(v*100).toFixed(1)}%`} onChange={setRoyalty} color="#8b5cf6" />
          <Slider label="WORKING INTEREST" value={workingInt} min={0.25} max={1.0} step={0.05}
            format={v => `${(v*100).toFixed(0)}%`} onChange={setWorkingInt} color="#8b5cf6" />
          <Slider label="DISCOUNT RATE (%/yr)" value={discountRate} min={0.05} max={0.25} step={0.01}
            format={v => `${(v*100).toFixed(0)}%`} onChange={setDiscountRate} color="#ec4899" />
          <Slider label="SEVERANCE TAX" value={severanceTax} min={0.02} max={0.10} step={0.001}
            format={v => `${(v*100).toFixed(1)}%`} onChange={setSeveranceTax} color="#ec4899" />
          <Slider label="ECON. LIMIT (bbl/d)" value={qEconLimit} min={5} max={60} step={1}
            format={v => `${v}`} onChange={setQEconLimit} color="#14b8a6" />

          {/* DCA Fixed Params */}
          <div style={{ marginTop: 20, paddingTop: 12, borderTop: "1px solid #1e293b" }}>
            <div style={{ fontSize: 10, color: "#475569", fontFamily: "monospace",
              letterSpacing: "0.1em", marginBottom: 10 }}>
              DCA PARAMETERS (FIXED)
            </div>
            {[
              ["q_i", "800 bbl/day"],
              ["D_i", "8.0%/month"],
              ["b", "1.3 (shale)"],
              ["D_min", "0.8%/month"],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between",
                marginBottom: 6, fontSize: 11 }}>
                <span style={{ color: "#475569", fontFamily: "monospace" }}>{k}</span>
                <span style={{ color: "#94a3b8", fontFamily: "monospace" }}>{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Panel — Charts */}
        <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>

          {/* KPI Row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 20 }}>
            <KPICard
              label="NPV (10%)"
              value={npvM}
              unit="$M"
              sub={isProfit ? "▲ economic" : "▼ sub-economic"}
              positive={isProfit}
              highlight
            />
            <KPICard
              label="PAYOUT"
              value={payoutMonth ?? "—"}
              unit="months"
              sub={payoutMonth ? `${(payoutMonth/12).toFixed(1)} years` : "no payout"}
              positive={payoutMonth !== null && payoutMonth < 36}
            />
            <KPICard
              label="EUR (P50)"
              value={eur.toFixed(2)}
              unit="MMbbl"
              sub={`${(eur * 1000 / (rows.length || 1)).toFixed(1)} MBbl/yr avg`}
            />
            <KPICard
              label="BREAKEVEN"
              value={rows.length ? `$${(capex * 1e6 / (eur * 1e6 * (1 - royalty) * workingInt)).toFixed(0)}` : "—"}
              unit="/bbl"
              sub="opex-only breakeven"
              positive={capex * 1e6 / (eur * 1e6 * (1 - royalty) * workingInt) < oilPrice}
            />
          </div>

          {/* Tabs */}
          <div style={{ display: "flex", gap: 0, marginBottom: 16,
            borderBottom: "1px solid #1e293b" }}>
            {tabs.map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  padding: "8px 16px", fontSize: 11, fontFamily: "monospace",
                  letterSpacing: "0.08em",
                  color: activeTab === tab.id ? "#0ea5e9" : "#475569",
                  borderBottom: activeTab === tab.id ? "2px solid #0ea5e9" : "2px solid transparent",
                  transition: "all 0.15s"
                }}>
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── TAB: CASH FLOW ── */}
          {activeTab === "cashflow" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Cumulative CF */}
              <div style={{ background: "#0a1628", borderRadius: 8,
                border: "1px solid #1e293b", padding: 16 }}>
                <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                  letterSpacing: "0.08em", marginBottom: 12 }}>
                  CUMULATIVE CASH FLOW vs CAPEX RECOVERY
                </div>
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={rows} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                    <defs>
                      <linearGradient id="cfGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 10 }}
                      label={{ value: "Month", position: "insideBottom", fill: "#475569", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#475569", fontSize: 10 }}
                      tickFormatter={v => `$${v.toFixed(1)}M`} />
                    <Tooltip content={<CustomTooltip prefix="$" suffix="M" />} />
                    <ReferenceLine y={0} stroke="#ef4444" strokeDasharray="4 2" strokeWidth={1.5} />
                    <ReferenceLine y={-capex} stroke="#f59e0b" strokeDasharray="4 2" strokeWidth={1} />
                    {payoutMonth && (
                      <ReferenceLine x={payoutMonth} stroke="#22c55e"
                        strokeDasharray="4 2" strokeWidth={1.5}
                        label={{ value: `Payout`, fill: "#22c55e", fontSize: 9 }} />
                    )}
                    <Area type="monotone" dataKey="cumCF" name="Cum CF ($M)"
                      stroke="#22c55e" fill="url(#cfGrad)" strokeWidth={2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Monthly CF + NPV Contribution */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div style={{ background: "#0a1628", borderRadius: 8,
                  border: "1px solid #1e293b", padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                    letterSpacing: "0.08em", marginBottom: 12 }}>
                    MONTHLY NET CASH FLOW ($M)
                  </div>
                  <ResponsiveContainer width="100%" height={160}>
                    <BarChart data={rows.slice(0, 60)} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 9 }} />
                      <YAxis tick={{ fill: "#475569", fontSize: 9 }} tickFormatter={v => `$${v.toFixed(2)}M`} />
                      <Tooltip content={<CustomTooltip prefix="$" suffix="M" />} />
                      <Bar dataKey="netCF" name="Net CF" fill="#0ea5e9" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ background: "#0a1628", borderRadius: 8,
                  border: "1px solid #1e293b", padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                    letterSpacing: "0.08em", marginBottom: 12 }}>
                    NPV CONTRIBUTION BY MONTH ($M)
                  </div>
                  <ResponsiveContainer width="100%" height={160}>
                    <BarChart data={rows.slice(0, 60)} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 9 }} />
                      <YAxis tick={{ fill: "#475569", fontSize: 9 }} tickFormatter={v => `$${v.toFixed(2)}M`} />
                      <Tooltip content={<CustomTooltip prefix="$" suffix="M" />} />
                      <Bar dataKey="npvContrib" name="NPV Contrib" fill="#8b5cf6" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ── TAB: PRODUCTION ── */}
          {activeTab === "production" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ background: "#0a1628", borderRadius: 8,
                border: "1px solid #1e293b", padding: 16 }}>
                <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                  letterSpacing: "0.08em", marginBottom: 12 }}>
                  PRODUCTION RATE FORECAST (bbl/day) — MODIFIED HYPERBOLIC b=1.3
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={rows} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                    <defs>
                      <linearGradient id="rateGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 10 }}
                      label={{ value: "Month", position: "insideBottom", fill: "#475569", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#475569", fontSize: 10 }}
                      label={{ value: "bbl/day", angle: -90, position: "insideLeft", fill: "#475569", fontSize: 10 }} />
                    <Tooltip content={<CustomTooltip suffix=" bbl/d" />} />
                    <ReferenceLine y={qEconLimit} stroke="#ef4444" strokeDasharray="4 2"
                      label={{ value: `Econ limit ${qEconLimit} bbl/d`, fill: "#ef4444", fontSize: 9 }} />
                    <Area type="monotone" dataKey="rate" name="Rate"
                      stroke="#f59e0b" fill="url(#rateGrad)" strokeWidth={2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div style={{ background: "#0a1628", borderRadius: 8,
                  border: "1px solid #1e293b", padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                    letterSpacing: "0.08em", marginBottom: 12 }}>
                    MONTHLY GROSS REVENUE ($M)
                  </div>
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={rows} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                      <defs>
                        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 9 }} />
                      <YAxis tick={{ fill: "#475569", fontSize: 9 }} tickFormatter={v => `$${v.toFixed(2)}M`} />
                      <Tooltip content={<CustomTooltip prefix="$" suffix="M" />} />
                      <Area type="monotone" dataKey="grossRev" name="Gross Rev"
                        stroke="#22c55e" fill="url(#revGrad)" strokeWidth={2} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ background: "#0a1628", borderRadius: 8,
                  border: "1px solid #1e293b", padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                    letterSpacing: "0.08em", marginBottom: 12 }}>
                    MONTHLY PRODUCTION (bbl)
                  </div>
                  <ResponsiveContainer width="100%" height={160}>
                    <BarChart data={rows.slice(0, 48)} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 9 }} />
                      <YAxis tick={{ fill: "#475569", fontSize: 9 }}
                        tickFormatter={v => `${(v/1000).toFixed(0)}K`} />
                      <Tooltip content={<CustomTooltip suffix=" bbl" />} />
                      <Bar dataKey="prod" name="Prod (bbl)" fill="#14b8a6" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ── TAB: SENSITIVITY ── */}
          {activeTab === "sensitivity" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ background: "#0a1628", borderRadius: 8,
                border: "1px solid #1e293b", padding: 16 }}>
                <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                  letterSpacing: "0.08em", marginBottom: 4 }}>
                  NPV SENSITIVITY MATRIX — PARAMETER ± VARIATION
                </div>
                <div style={{ fontSize: 10, color: "#334155", marginBottom: 12 }}>
                  Green = NPV positive · Red = NPV negative · Yellow = base case
                </div>
                <SensitivityTable
                  base={params}
                  params={sensitivityParams}
                  calcFn={calcEconomics}
                />
              </div>

              {/* Tornado chart */}
              <div style={{ background: "#0a1628", borderRadius: 8,
                border: "1px solid #1e293b", padding: 16 }}>
                <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace",
                  letterSpacing: "0.08em", marginBottom: 12 }}>
                  TORNADO CHART — NPV IMPACT OF ±20% PARAMETER CHANGE
                </div>
                {(() => {
                  const tornado = sensitivityParams.map(({ key, label, baseVal }) => {
                    const up = calcEconomics({ ...params, [key]: baseVal * 1.2 }).npv / 1e6;
                    const dn = calcEconomics({ ...params, [key]: baseVal * 0.8 }).npv / 1e6;
                    return { label, up, dn, range: up - dn };
                  }).sort((a, b) => b.range - a.range);

                  return (
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={tornado} layout="vertical"
                        margin={{ top: 5, right: 20, bottom: 5, left: 80 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis type="number" tick={{ fill: "#475569", fontSize: 10 }}
                          tickFormatter={v => `$${v.toFixed(1)}M`} />
                        <YAxis type="category" dataKey="label"
                          tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <Tooltip formatter={(v) => `$${Number(v).toFixed(2)}M`} />
                        <Bar dataKey="up" name="+20%" fill="#22c55e" radius={[0, 3, 3, 0]} />
                        <Bar dataKey="dn" name="-20%" fill="#ef4444" radius={[3, 0, 0, 3]} />
                        <Legend wrapperStyle={{ fontSize: 10, color: "#64748b" }} />
                      </BarChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
