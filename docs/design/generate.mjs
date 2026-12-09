// Genereert de drie ontwerprichtingen voor Fase 4 (master prompt §11.1, ADR 0002) als statische HTML.
// Alle gegevens zijn fictief en komen uit de centrale demo-dataset (app.demo_catalog).
// Gebruik: node docs/design/generate.mjs  → docs/design/richtingen/*.html
// Screenshots: node docs/design/screenshot.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "richtingen");
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- gegevens (fictief, uit de demo-dataset)
const KPI = { total: 94, online: 87, offline: 6, maintenance: 1, attention: 20, critical: 2 };
const ISSUES = [
  { sev: "crit", title: "SW-TLB-02 onbereikbaar", detail: "Geen heartbeat sinds 3 u 10 min · 4 afhankelijke apparaten offline", where: "Distributiecentrum Tilburg", age: "3 u" },
  { sev: "crit", title: "Firewallregel blokkeert onbekende uitgaande verbinding", detail: "FW-01 (Cisco) · beveiligingsgebeurtenis", where: "Hoofdkantoor Utrecht", age: "2 u" },
  { sev: "warn", title: "Back-upopslag 93% vol", detail: "NAS-UTR-01 · groeit ± 3,5% per week", where: "Hoofdkantoor Utrecht", age: "4 u" },
  { sev: "warn", title: "CPU 91% op SRV-APP-02", detail: "Al 1 u boven de drempel van 85%", where: "Hoofdkantoor Utrecht", age: "1 u" },
  { sev: "warn", title: "Certificaat Mailrelay verloopt over 6 dagen", detail: "Vernieuwen vóór 15-12-2026", where: "Hoofdkantoor Utrecht", age: "6 u" },
  { sev: "unk", title: "LT-UTR-017 al 9 dagen niet gezien", detail: "Laptop · eigenaar R. de Wit", where: "Hoofdkantoor Utrecht", age: "9 d" },
];
const LOCATIONS = [
  { name: "Hoofdkantoor Utrecht", total: 61, online: 59, offline: 1, maintenance: 1 },
  { name: "Distributiecentrum Tilburg", total: 33, online: 28, offline: 5, maintenance: 0 },
];
// Nieuwste eerst.
const EVENTS = [
  { sev: "warn", time: "13:34", text: "SRV-APP-02: CPU boven 85%" },
  { sev: "crit", time: "12:34", text: "FW-01 (Cisco): uitgaande verbinding geblokkeerd" },
  { sev: "warn", time: "11:26", text: "SW-TLB-CORE-01: poort gi1/0/12 naar SW-TLB-02 down" },
  { sev: "warn", time: "11:25", text: "WS-TLB-004, -005, -006 en PRN-TLB-03 onbereikbaar via SW-TLB-02" },
  { sev: "crit", time: "11:24", text: "SW-TLB-02 offline: geen heartbeat meer" },
  { sev: "info", time: "09:34", text: "ESX-UTR-02 in onderhoud; VM's verplaatst naar ESX-UTR-01" },
];
const SWITCH_EVENTS = EVENTS.filter((e) => /SW-TLB/.test(e.text));
const DEVICES = [
  ["AP-TLB-01", "Access point", "Distributiecentrum Tilburg", "10.20.30.21", "ok", "Online", 12, "1 min", "Netwerkteam"],
  ["ERP-database", "Database", "Hoofdkantoor Utrecht", "—", "ok", "Online", 61, "1 min", "Finance IT"],
  ["ESX-UTR-01", "Server", "Hoofdkantoor Utrecht", "10.10.10.11", "ok", "Online", 58, "1 min", "IT-beheer"],
  ["ESX-UTR-02", "Server", "Hoofdkantoor Utrecht", "10.10.10.12", "info", "Onderhoud", 4, "1 min", "IT-beheer"],
  ["FW-01 (Cisco)", "Firewall", "Hoofdkantoor Utrecht", "10.10.30.2", "warn", "Verouderd", 31, "1 min", "Netwerkteam"],
  ["LT-UTR-016", "Laptop", "Hoofdkantoor Utrecht", "10.10.40.116", "warn", "Windows 10 (EOL)", 44, "3 min", "S. Dijkstra"],
  ["LT-UTR-017", "Laptop", "Hoofdkantoor Utrecht", "10.10.40.117", "unk", "Onbekend", null, "9 d", "R. de Wit"],
  ["NAS-UTR-01", "Opslag", "Hoofdkantoor Utrecht", "10.10.10.20", "warn", "Schijf 93%", 22, "1 min", "IT-beheer"],
  ["PRN-TLB-03", "Printer", "Distributiecentrum Tilburg", "10.20.50.13", "crit", "Offline", null, "3 u", "IT-beheer"],
  ["SRV-APP-01", "Server", "Hoofdkantoor Utrecht", "10.10.10.41", "ok", "Online", 47, "1 min", "IT-beheer"],
  ["SRV-APP-02", "Server", "Hoofdkantoor Utrecht", "10.10.10.42", "warn", "CPU 91%", 91, "1 min", "—"],
  ["SRV-DB-01", "Server", "Hoofdkantoor Utrecht", "10.10.10.43", "ok", "Online", 39, "1 min", "IT-beheer"],
  ["SW-TLB-02", "Switch", "Distributiecentrum Tilburg", "10.20.30.12", "crit", "Offline", null, "3 u", "Netwerkteam"],
  ["SW-UTR-CORE-01", "Switch", "Hoofdkantoor Utrecht", "10.10.30.3", "ok", "Online", 18, "1 min", "Netwerkteam"],
  ["WS-TLB-004", "Desktop", "Distributiecentrum Tilburg", "10.20.10.134", "crit", "Offline", null, "3 u", "D. Visser"],
  ["WS-UTR-003", "Desktop", "Hoofdkantoor Utrecht", "10.10.20.103", "ok", "Online", 26, "2 min", "C. Bakker"],
];
const STATUS_LABEL = { ok: "Normaal", warn: "Waarschuwing", crit: "Kritiek", unk: "Onbekend", info: "Informatie" };

// Deterministische reeks (geen willekeur), bijv. netwerkverkeer over 24 uur.
const series = (n, base, amp, seed, drop = -1) => Array.from({ length: n }, (_, i) => {
  if (drop >= 0 && i >= drop) return null;
  const hour = (i / n) * 24;
  const day = hour > 7 && hour < 18 ? 1 : 0.35;
  return base + amp * day * (0.75 + 0.25 * Math.sin(i * 0.7 + seed)) + ((i * 7 + seed) % 5);
});

// ---------------------------------------------------------------- iconen (één set: eenvoudige lijnen, 24×24)
const ICON = {
  ok: '<path d="M20 6 9 17l-5-5"/>',
  warn: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  crit: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>',
  unk: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>',
  devices: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>',
  topology: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 12h5M12 12l5-6M12 12l5 6"/>',
  alerts: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  risk: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z"/>',
  auto: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  ai: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="5"/>',
  audit: '<path d="M8 3h8l4 4v14H4V3h4"/><path d="M8 12h8M8 16h6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
};
const icon = (name, cls = "ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
// Zonder zichtbaar label krijgt het icoon een tekst voor schermlezers: status nooit alleen via kleur of vorm.
const status = (sev, label = STATUS_LABEL[sev]) => `<span class="st st-${sev}">${icon(sev, "ic st-ic")}${label ? `<span>${label}</span>` : `<span class="sr-only">${STATUS_LABEL[sev]}: </span>`}</span>`;

function line(values, { w = 600, h = 140, max, cls = "ln-a", svgClass = "chart" } = {}) {
  const pts = values.map((v, i) => (v == null ? null : [(i / (values.length - 1)) * w, h - (v / max) * (h - 8) - 4]));
  const segs = []; let cur = [];
  for (const p of pts) { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } }
  if (cur.length) segs.push(cur);
  const grid = [0.25, 0.5, 0.75].map((f) => `<line class="grid" x1="0" x2="${w}" y1="${h * f}" y2="${h * f}"/>`).join("");
  return `<svg class="${svgClass}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Grafiek">${grid}${segs.map((s) => `<polyline class="${cls}" points="${s.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}"/>`).join("")}</svg>`;
}
const spark = (values, max) => line(values, { w: 90, h: 22, max, cls: "ln-spark", svgClass: "chart spark" });

const NAV = [["dashboard", "Overzicht"], ["devices", "Apparaten"], ["topology", "Topologie"], ["alerts", "Meldingen"], ["risk", "Risico's"], ["auto", "Automatisering"], ["ai", "AI-assistent"], ["audit", "Auditlog"], ["settings", "Beheer"]];

// ---------------------------------------------------------------- richtingen
const DIRECTIONS = {
  a: { name: "A · Werkbank", tagline: "Compact en tabelgericht, voor de beheerder die snel scant.", modes: ["licht", "donker"] },
  b: { name: "B · Rustig overzicht", tagline: "Ruim en taakgericht: eerst wat aandacht vraagt, details op aanvraag.", modes: ["licht", "donker"] },
  c: { name: "C · Controlekamer", tagline: "Donker en paneelgericht, voor monitoring op een groot scherm.", modes: ["donker", "licht"] },
};

const BASE_CSS = `
*{box-sizing:border-box}html{color-scheme:light}html.donker{color-scheme:dark}
body{margin:0;background:var(--bg);color:var(--ink);font:var(--fs)/1.45 var(--font);-webkit-font-smoothing:antialiased}
a{color:var(--ac);text-decoration:none}h1,h2,h3{margin:0;font-weight:650}
.ic{width:16px;height:16px;flex:none}.num{font-variant-numeric:tabular-nums}
.st{display:inline-flex;align-items:center;gap:.35rem;font-weight:550;white-space:nowrap}.st-ic{width:14px;height:14px}
.st-ok{color:var(--ok)}.st-warn{color:var(--wa)}.st-crit{color:var(--da)}.st-unk{color:var(--mu)}.st-info{color:var(--in)}
.chart{width:100%;height:140px;display:block}.chart .grid{stroke:var(--ln);stroke-width:1;vector-effect:non-scaling-stroke}
.chart polyline{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}.ln-a{stroke:var(--c1)}.ln-b{stroke:var(--c2)}
.ln-spark{stroke:var(--mu);stroke-width:1.5!important}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}svg.chart.spark{height:22px;width:90px}td{white-space:nowrap}td:has(b),td:has(.muted){white-space:normal}
table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:600;color:var(--mu);white-space:nowrap}
.demo-tag{color:var(--wa);background:var(--was);border-radius:var(--r);padding:.1rem .45rem;font-size:.72em;font-weight:700;letter-spacing:.06em}
.bar{height:6px;border-radius:3px;background:var(--ln);overflow:hidden}.bar>i{display:block;height:100%;background:var(--c1)}
.bar.warn>i{background:var(--wa)}.bar.crit>i{background:var(--da)}
dl{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1rem;margin:0}dt{color:var(--mu)}dd{margin:0}
`;

const TOKENS = {
  a: {
    licht: "--bg:#f3f4f6;--sf:#fff;--sf2:#f9fafb;--ink:#111827;--mu:#5b6472;--ln:#e2e5ea;--ac:#1d5fd1;--acs:#e8effc;--ok:#1d7a46;--wa:#a65b00;--was:#fdf1e1;--da:#c22f2f;--das:#fdeaea;--in:#1d5fd1;--c1:#1d5fd1;--c2:#7c4dcc;--nav:#1f2733;--navink:#e7ebf0;--navmu:#9aa5b4",
    donker: "--bg:#0f1318;--sf:#171c23;--sf2:#1c222a;--ink:#e6eaf0;--mu:#97a1ae;--ln:#2a323c;--ac:#6ea3ff;--acs:#1c2a40;--ok:#4cc38a;--wa:#f0a845;--was:#3a2c17;--da:#ff6b6b;--das:#3d1f22;--in:#6ea3ff;--c1:#6ea3ff;--c2:#b393f5;--nav:#0b0e12;--navink:#e6eaf0;--navmu:#8a94a2",
    extra: "--font:ui-sans-serif,system-ui,'Segoe UI',Roboto,sans-serif;--fs:13px;--r:4px",
  },
  b: {
    licht: "--bg:#f6f7f5;--sf:#fff;--sf2:#fbfbfa;--ink:#1b2320;--mu:#5d6964;--ln:#e1e5e2;--ac:#0d6e66;--acs:#e3f1ef;--ok:#1f7a4a;--wa:#a35a00;--was:#fcf0df;--da:#bf2f38;--das:#fbe9ea;--in:#2563a8;--c1:#0d6e66;--c2:#2563a8",
    donker: "--bg:#121614;--sf:#1a201d;--sf2:#1f2622;--ink:#e7ece9;--mu:#9aa6a0;--ln:#2c3531;--ac:#4fc1b4;--acs:#16302c;--ok:#55c48a;--wa:#eda84a;--was:#3a2d18;--da:#f06b72;--das:#3b1f22;--in:#78a9e8;--c1:#4fc1b4;--c2:#78a9e8",
    extra: "--font:ui-sans-serif,system-ui,'Segoe UI',Roboto,sans-serif;--fs:15px;--r:8px",
  },
  c: {
    donker: "--bg:#0b0f14;--sf:#121820;--sf2:#18202a;--ink:#e2e8ef;--mu:#8b97a5;--ln:#243040;--ac:#5aa9ff;--acs:#132538;--ok:#3ccf8e;--wa:#f5a524;--was:#36290f;--da:#ff5c6c;--das:#3a1820;--in:#5aa9ff;--c1:#5aa9ff;--c2:#c38cff",
    licht: "--bg:#eef1f5;--sf:#fff;--sf2:#f6f8fa;--ink:#0f1720;--mu:#56616e;--ln:#d9dee5;--ac:#0b62c4;--acs:#e3eefb;--ok:#137a4b;--wa:#9c5800;--was:#fcefdc;--da:#c4283a;--das:#fbe7ea;--in:#0b62c4;--c1:#0b62c4;--c2:#8040c8",
    extra: "--font:ui-sans-serif,system-ui,'Segoe UI',Roboto,sans-serif;--mono:ui-monospace,'Cascadia Mono',Consolas,monospace;--fs:14px;--r:6px",
  },
};

const CSS = {
  a: `
.shell{display:grid;grid-template-columns:200px 1fr;min-height:100vh}
.side{background:var(--nav);color:var(--navink);padding:.75rem .5rem}.brand{font-weight:750;letter-spacing:.14em;padding:.25rem .6rem .9rem;font-size:12px}
.side a{display:flex;align-items:center;gap:.6rem;color:var(--navmu);padding:.4rem .6rem;border-radius:var(--r)}.side a.on{background:rgba(255,255,255,.08);color:var(--navink);font-weight:600}
.top{display:flex;align-items:center;gap:.75rem;height:44px;padding:0 1rem;border-bottom:1px solid var(--ln);background:var(--sf)}
.crumb{color:var(--mu)}.crumb b{color:var(--ink)}.sp{flex:1}.search{display:flex;align-items:center;gap:.4rem;border:1px solid var(--ln);border-radius:var(--r);padding:.25rem .5rem;color:var(--mu);width:260px;background:var(--sf2)}
.env{display:flex;border:1px solid var(--ln);border-radius:var(--r);overflow:hidden}.env span{padding:.2rem .6rem;color:var(--mu)}.env .on{background:var(--was);color:var(--wa);font-weight:700}
main{padding:1rem}.h{display:flex;align-items:baseline;gap:.75rem;margin-bottom:.75rem}.h h1{font-size:18px}.h p{margin:0;color:var(--mu)}
.kpis{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid var(--ln);background:var(--sf);border-radius:var(--r);margin-bottom:1rem}
.kpis div{padding:.55rem .8rem;border-right:1px solid var(--ln)}.kpis div:last-child{border:0}.kpis b{display:block;font-size:20px}.kpis small{color:var(--mu)}
.grid2{display:grid;grid-template-columns:2fr 1fr;gap:1rem}.panel{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r)}
.panel>header{display:flex;align-items:center;gap:.5rem;padding:.5rem .75rem;border-bottom:1px solid var(--ln);font-weight:600}.panel>header small{color:var(--mu);font-weight:400}
td,th{padding:.35rem .75rem;border-bottom:1px solid var(--ln)}tr:last-child td{border-bottom:0}th{font-size:12px;background:var(--sf2)}
.pad{padding:.75rem}.muted{color:var(--mu)}.legend{display:flex;gap:1rem;color:var(--mu);font-size:12px;padding:0 .75rem .5rem}.legend i{display:inline-block;width:10px;height:2px;margin-right:.35rem;vertical-align:middle}
.toolbar{display:flex;gap:.5rem;align-items:center;margin-bottom:.5rem}.btn{border:1px solid var(--ln);background:var(--sf);border-radius:var(--r);padding:.25rem .6rem;color:var(--ink)}.btn.pri{background:var(--ac);border-color:var(--ac);color:#fff}
.chip{border:1px solid var(--ln);border-radius:var(--r);padding:.15rem .5rem;color:var(--mu);background:var(--sf)}
.tabs{display:flex;gap:1rem;border-bottom:1px solid var(--ln);margin-bottom:.75rem}.tabs span{padding:.4rem 0;color:var(--mu)}.tabs .on{color:var(--ink);border-bottom:2px solid var(--ac);font-weight:600}
`,
  b: `
.top{display:flex;align-items:center;gap:1.5rem;padding:0 2rem;height:60px;background:var(--sf);border-bottom:1px solid var(--ln)}
.brand{font-weight:750;letter-spacing:.16em;font-size:13px}.nav{display:flex;gap:.25rem}.nav a{display:flex;gap:.4rem;align-items:center;padding:.4rem .75rem;border-radius:var(--r);color:var(--mu)}
.nav a.on{background:var(--acs);color:var(--ac);font-weight:600}.sp{flex:1}.env{display:flex;align-items:center;gap:.5rem;color:var(--mu)}
.envbar{background:var(--was);color:var(--wa);padding:.4rem 2rem;font-weight:600;font-size:13px}
main{max-width:1180px;margin:0 auto;padding:2rem}.h h1{font-size:26px}.h p{margin:.25rem 0 0;color:var(--mu)}
.summary{display:flex;gap:1rem;align-items:center;margin:1.5rem 0;padding:1.1rem 1.25rem;border-radius:var(--r);background:var(--das);color:var(--ink)}
.summary .big{font-size:20px;font-weight:650}.summary .st{font-size:15px}
section{margin-top:2rem}section>h2{font-size:17px;margin-bottom:.75rem;display:flex;align-items:baseline;gap:.75rem}section>h2 small{color:var(--mu);font-weight:400;font-size:14px}
.issues{border-top:1px solid var(--ln)}.issue{display:grid;grid-template-columns:150px 1fr auto;gap:1rem;align-items:center;padding:.85rem 0;border-bottom:1px solid var(--ln)}
.issue p{margin:.1rem 0 0;color:var(--mu);font-size:14px}.issue .age{color:var(--mu);font-size:14px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:2rem}.loc{padding:1rem 0;border-bottom:1px solid var(--ln)}.loc header{display:flex;justify-content:space-between;margin-bottom:.5rem}
.facts{display:flex;gap:2rem;margin:1rem 0 0}.facts div b{display:block;font-size:24px}.facts div small{color:var(--mu)}
td,th{padding:.7rem .5rem;border-bottom:1px solid var(--ln)}th{font-size:13px}.muted{color:var(--mu)}
.toolbar{display:flex;gap:.6rem;align-items:center;margin:1.25rem 0}.btn{border:1px solid var(--ln);background:var(--sf);border-radius:var(--r);padding:.45rem .9rem;color:var(--ink)}.btn.pri{background:var(--ac);border-color:var(--ac);color:#fff}
.input{flex:1;max-width:420px;border:1px solid var(--ln);border-radius:var(--r);padding:.45rem .75rem;color:var(--mu);background:var(--sf);display:flex;gap:.5rem;align-items:center}
.seg{display:flex;gap:.4rem}.seg span{padding:.3rem .7rem;border-radius:99px;border:1px solid var(--ln);color:var(--mu);font-size:14px}.seg .on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.box{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r);padding:1.25rem}.legend{display:flex;gap:1rem;color:var(--mu);font-size:13px;margin-top:.5rem}.legend i{display:inline-block;width:12px;height:2px;margin-right:.35rem;vertical-align:middle}
`,
  c: `
.shell{display:grid;grid-template-columns:56px 1fr;min-height:100vh}
.rail{background:var(--sf);border-right:1px solid var(--ln);display:flex;flex-direction:column;align-items:center;gap:.25rem;padding:.6rem 0}
.rail .logo{width:30px;height:30px;border-radius:var(--r);background:var(--ac);margin-bottom:.6rem}.rail a{width:38px;height:38px;display:grid;place-items:center;border-radius:var(--r);color:var(--mu)}
.rail a.on{background:var(--acs);color:var(--ac)}.rail .ic{width:19px;height:19px}
.top{display:flex;align-items:center;gap:1rem;height:48px;padding:0 1rem;border-bottom:1px solid var(--ln)}
.top h1{font-size:15px}.sp{flex:1}.pill{border:1px solid var(--ln);border-radius:99px;padding:.15rem .7rem;color:var(--mu);font-size:12px}.pill.on{border-color:var(--ac);color:var(--ac)}
main{padding:.9rem}.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:.75rem}
.p{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r);padding:.75rem .85rem}.p h2{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mu);font-weight:650;margin-bottom:.55rem;display:flex;justify-content:space-between}
.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s7{grid-column:span 7}.s8{grid-column:span 8}.s12{grid-column:span 12}
.big{font:600 34px/1.1 var(--mono)}.big small{font:500 13px var(--font);color:var(--mu);margin-left:.4rem}
.tile-ok{border-top:2px solid var(--ok)}.tile-crit{border-top:2px solid var(--da)}.tile-warn{border-top:2px solid var(--wa)}.tile-unk{border-top:2px solid var(--mu)}
.feed div{display:grid;grid-template-columns:44px 1fr;gap:.5rem;padding:.35rem 0;border-bottom:1px solid var(--ln);font-size:13px}.feed time{font-family:var(--mono);color:var(--mu)}
.hm{display:grid;grid-template-columns:repeat(24,1fr);gap:3px}.hm i{height:14px;border-radius:2px;background:var(--ok);opacity:.85}.hm i.w{background:var(--wa)}.hm i.c{background:var(--da)}.hm i.u{background:var(--ln)}
.hml{display:grid;grid-template-columns:170px 1fr;gap:.6rem;align-items:center;font-size:13px;margin:.35rem 0}
td,th{padding:.4rem .6rem;border-bottom:1px solid var(--ln)}th{font-size:11px;letter-spacing:.06em;text-transform:uppercase}.mono{font-family:var(--mono)}.muted{color:var(--mu)}
.toolbar{display:flex;gap:.5rem;align-items:center;margin-bottom:.75rem}.btn{border:1px solid var(--ln);background:var(--sf2);border-radius:var(--r);padding:.3rem .7rem;color:var(--ink)}.btn.pri{background:var(--ac);border-color:var(--ac);color:#06121f}
.input{border:1px solid var(--ln);border-radius:var(--r);padding:.3rem .6rem;color:var(--mu);background:var(--sf2);display:flex;gap:.4rem;align-items:center;width:320px}
.legend{display:flex;gap:1rem;color:var(--mu);font-size:12px;margin-top:.35rem}.legend i{display:inline-block;width:10px;height:2px;margin-right:.35rem;vertical-align:middle}
`,
};

const net = series(96, 120, 260, 1), netOut = series(96, 60, 120, 3);
const cpu = series(96, 25, 30, 2), mem = series(96, 48, 12, 5);
const swCpu = series(96, 14, 6, 4, 83), swTraffic = series(96, 40, 90, 6, 83);
const devRow = (d, dir) => {
  const [name, type, loc, ip, sev, label, load, seen, owner] = d;
  const loadCell = load == null ? '<span class="muted">Geen meting</span>' : `<span class="num">${load}%</span>`;
  if (dir === "b") return `<tr><td><a>${name}</a><div class="muted" style="font-size:13px">${type}</div></td><td>${status(sev, label)}</td><td>${loc}</td><td class="num">${ip}</td><td>${seen}</td></tr>`;
  if (dir === "c") return `<tr><td><a>${name}</a></td><td>${type}</td><td>${status(sev, label)}</td><td class="mono">${ip}</td><td>${loc.split(" ").pop()}</td><td>${load == null ? '<span class="muted">—</span>' : `<span class="mono">${load}%</span>`}</td><td class="mono muted">${seen}</td></tr>`;
  return `<tr><td><input type="checkbox" aria-label="Selecteer ${name}"></td><td><a>${name}</a></td><td>${type}</td><td>${status(sev, label)}</td><td class="num">${ip}</td><td>${loc}</td><td>${loadCell}</td><td>${load == null ? "" : spark(series(30, load * 0.7, load * 0.4, name.length), 100)}</td><td class="muted">${seen}</td><td>${owner}</td></tr>`;
};

// ---------------------------------------------------------------- schermen per richting
function chrome(dir, page, body) {
  if (dir === "a") return `<div class="shell"><aside class="side"><div class="brand">NEXORA</div>${NAV.map(([k, l]) => `<a class="${(page === "dashboard" && k === "dashboard") || (page !== "dashboard" && k === "devices") ? "on" : ""}">${icon(k)}${l}</a>`).join("")}</aside>
<div><div class="top"><span class="crumb">Voorbeeldbedrijf · <b>${page === "dashboard" ? "Overzicht" : page === "tabel" ? "Apparaten" : "Apparaten / SW-TLB-02"}</b></span><span class="sp"></span><span class="search">${icon("search")}Zoeken (Ctrl K)</span><span class="env"><span class="on">Demo</span><span>Productie</span></span><span class="muted">A. de Vries · Beheerder</span></div><main>${body}</main></div></div>`;
  if (dir === "b") return `<div class="top"><span class="brand">NEXORA</span><nav class="nav">${NAV.slice(0, 5).map(([k, l]) => `<a class="${(page === "dashboard" && k === "dashboard") || (page !== "dashboard" && k === "devices") ? "on" : ""}">${l}</a>`).join("")}<a>Meer ▾</a></nav><span class="sp"></span><span class="env">Omgeving <span class="demo-tag">DEMO</span></span><span class="muted">A. de Vries</span></div>
<div class="envbar">Je bekijkt de demo-omgeving. Alle gegevens zijn fictief.</div><main>${body}</main>`;
  return `<div class="shell"><aside class="rail"><div class="logo" aria-hidden="true"></div>${NAV.map(([k, l]) => `<a title="${l}" class="${(page === "dashboard" && k === "dashboard") || (page !== "dashboard" && k === "devices") ? "on" : ""}">${icon(k)}</a>`).join("")}</aside>
<div><div class="top"><h1>${page === "dashboard" ? "Overzicht" : page === "tabel" ? "Apparaten" : "SW-TLB-02"}</h1><span class="pill">Alle locaties</span><span class="pill on">Laatste 24 uur</span><span class="sp"></span><span class="input">${icon("search")}Zoeken</span><span class="demo-tag">DEMO</span><span class="muted">A. de Vries</span></div><main>${body}</main></div></div>`;
}

const DASH = {
  a: () => `<div class="h"><h1>Overzicht</h1><p>Voorbeeldbedrijf · laatste meting 1 min geleden</p></div>
<div class="kpis num"><div><b>94</b><small>Apparaten</small></div><div><b>87</b><small>${status("ok", "Online")}</small></div><div><b>6</b><small>${status("crit", "Offline")}</small></div><div><b>1</b><small>${status("info", "Onderhoud")}</small></div><div><b>2</b><small>${status("crit", "Kritieke meldingen")}</small></div><div><b>20</b><small>${status("warn", "Aandacht")}</small></div></div>
<div class="grid2"><div class="panel"><header>Open meldingen <small>6 · gesorteerd op ernst</small><span class="sp"></span><a>Alle meldingen</a></header><table><thead><tr><th>Ernst</th><th>Melding</th><th>Locatie</th><th>Sinds</th></tr></thead><tbody>${ISSUES.map((i) => `<tr><td>${status(i.sev)}</td><td><b>${i.title}</b><div class="muted">${i.detail}</div></td><td>${i.where}</td><td class="num">${i.age}</td></tr>`).join("")}</tbody></table></div>
<div style="display:grid;gap:1rem;align-content:start"><div class="panel"><header>Locaties</header><table><tbody>${LOCATIONS.map((l) => `<tr><td><b>${l.name}</b><div class="muted num">${l.total} apparaten</div></td><td class="num">${status("ok", String(l.online))}</td><td class="num">${status(l.offline ? "crit" : "ok", String(l.offline))}</td></tr>`).join("")}</tbody></table></div>
<div class="panel"><header>Netwerkverkeer <small>alle locaties · 24 uur</small></header><div class="pad">${line(net, { max: 420 }).replace('class="chart"', 'class="chart"')}${line(netOut, { max: 420, cls: "ln-b" }).replace("<svg", '<svg style="margin-top:-140px"')}</div><div class="legend"><span><i style="background:var(--c1)"></i>Inkomend</span><span><i style="background:var(--c2)"></i>Uitgaand</span><span>Piek 412 Mb/s om 10:40</span></div></div></div></div>
<div class="panel" style="margin-top:1rem"><header>Recente gebeurtenissen</header><table><tbody>${EVENTS.map((e) => `<tr><td class="num muted" style="width:60px">${e.time}</td><td style="width:140px">${status(e.sev)}</td><td>${e.text}</td></tr>`).join("")}</tbody></table></div>`,
  b: () => `<div class="h"><h1>Goedemiddag</h1><p>Voorbeeldbedrijf · 2 locaties · 94 apparaten</p></div>
<div class="summary">${status("crit", "")}<div><div class="big">2 problemen vragen nu je aandacht</div><div class="muted">In Tilburg is een switch uitgevallen; 4 apparaten erachter zijn offline. Daarnaast 4 waarschuwingen.</div></div><span class="sp" style="flex:1"></span><a class="btn pri">Bekijk storing</a></div>
<section><h2>Wat aandacht vraagt <small>6 open</small></h2><div class="issues">${ISSUES.map((i) => `<div class="issue">${status(i.sev)}<div><b>${i.title}</b><p>${i.detail} · ${i.where}</p></div><span class="age">${i.age} geleden</span></div>`).join("")}</div></section>
<section class="cols"><div><h2>Locaties</h2>${LOCATIONS.map((l) => `<div class="loc"><header><b>${l.name}</b><span class="muted num">${l.total} apparaten</span></header><div class="bar ${l.offline > 2 ? "crit" : ""}"><i style="width:${(l.online / l.total) * 100}%"></i></div><div class="facts num" style="gap:1.5rem;margin-top:.6rem"><span>${status("ok", l.online + " online")}</span><span>${status(l.offline ? "crit" : "ok", l.offline + " offline")}</span>${l.maintenance ? `<span>${status("info", l.maintenance + " onderhoud")}</span>` : ""}</div></div>`).join("")}</div>
<div><h2>Netwerkverkeer <small>24 uur</small></h2><div class="box">${line(net, { max: 420 })}<div class="legend"><span><i style="background:var(--c1)"></i>Inkomend, alle locaties</span><span>Nu 236 Mb/s</span></div></div></div></section>`,
  c: () => `<div class="grid">
<div class="p s3 tile-ok"><h2>Online</h2><div class="big">87<small>van 94</small></div></div>
<div class="p s3 tile-crit"><h2>Offline <span>${status("crit", "")}</span></h2><div class="big">6<small>5 in Tilburg</small></div></div>
<div class="p s3 tile-warn"><h2>Waarschuwingen</h2><div class="big">20<small>4 nieuw vandaag</small></div></div>
<div class="p s3 tile-unk"><h2>Onbekend</h2><div class="big">1<small>9 d niet gezien</small></div></div>
<div class="p s8"><h2>Beschikbaarheid per locatie <span>24 uur · per uur</span></h2>${LOCATIONS.map((l, li) => `<div class="hml"><span>${l.name}</span><div class="hm">${Array.from({ length: 24 }, (_, h) => `<i class="${li === 1 && h >= 21 ? "c" : li === 0 && h === 4 ? "w" : ""}"></i>`).join("")}</div></div>`).join("")}<div class="hml"><span class="muted">Legenda</span><div class="legend" style="margin:0">${status("ok", "Alles bereikbaar")}${status("warn", "Gedeeltelijk")}${status("crit", "Storing")}</div></div>
<h2 style="margin-top:1rem">Netwerkverkeer <span>Mb/s</span></h2>${line(net, { max: 420 })}${line(netOut, { max: 420, cls: "ln-b" }).replace("<svg", '<svg style="margin-top:-140px"')}<div class="legend"><span><i style="background:var(--c1)"></i>In</span><span><i style="background:var(--c2)"></i>Uit</span></div></div>
<div class="p s4"><h2>Gebeurtenissen <span>live</span></h2><div class="feed">${EVENTS.map((e) => `<div><time>${e.time}</time><span>${status(e.sev, "")} ${e.text}</span></div>`).join("")}</div></div>
<div class="p s12"><h2>Open meldingen</h2><table><thead><tr><th>Ernst</th><th>Melding</th><th>Locatie</th><th>Sinds</th></tr></thead><tbody>${ISSUES.map((i) => `<tr><td>${status(i.sev)}</td><td>${i.title} <span class="muted">· ${i.detail}</span></td><td>${i.where}</td><td class="mono">${i.age}</td></tr>`).join("")}</tbody></table></div></div>`,
};

const TABLE = {
  a: () => `<div class="h"><h1>Apparaten</h1><p class="num">94 apparaten · 16 getoond</p></div>
<div class="toolbar"><span class="search" style="width:320px">${icon("search")}Naam, IP, eigenaar…</span><span class="chip">Status: alle ▾</span><span class="chip">Type: alle ▾</span><span class="chip">Locatie: alle ▾</span><span class="sp" style="flex:1"></span><span class="btn">Exporteren</span><span class="btn pri">Apparaat toevoegen</span></div>
<div class="panel"><table><thead><tr><th></th><th>Naam ▲</th><th>Type</th><th>Status</th><th>IP-adres</th><th>Locatie</th><th>CPU</th><th>30 dagen</th><th>Laatst gezien</th><th>Eigenaar</th></tr></thead><tbody>${DEVICES.map((d) => devRow(d, "a")).join("")}</tbody></table></div>
<p class="muted">1-16 van 94 · <a>Volgende</a></p>`,
  b: () => `<div class="h"><h1>Apparaten</h1><p>94 apparaten op 2 locaties</p></div>
<div class="toolbar"><span class="input">${icon("search")}Zoek op naam, IP-adres of eigenaar</span><div class="seg"><span class="on">Alle 94</span><span>Problemen 13</span><span>Offline 6</span><span>Onderhoud 1</span></div><span class="sp" style="flex:1"></span><span class="btn pri">Apparaat toevoegen</span></div>
<div class="box" style="padding:.25rem 1rem"><table><thead><tr><th>Apparaat</th><th>Status</th><th>Locatie</th><th>IP-adres</th><th>Laatst gezien</th></tr></thead><tbody>${DEVICES.map((d) => devRow(d, "b")).join("")}</tbody></table></div>`,
  c: () => `<div class="toolbar"><span class="input">${icon("search")}Filter: status:offline locatie:tilburg</span><span class="pill on">Offline 6</span><span class="pill">Waarschuwing 20</span><span class="pill">Onderhoud 1</span><span class="sp" style="flex:1"></span><span class="btn">Kolommen</span><span class="btn pri">Toevoegen</span></div>
<div class="p" style="padding:0"><table><thead><tr><th>Naam</th><th>Type</th><th>Status</th><th>IP</th><th>Locatie</th><th>CPU</th><th>Gezien</th></tr></thead><tbody>${DEVICES.map((d) => devRow(d, "c")).join("")}</tbody></table></div>`,
};

const DEPENDENTS = [["WS-TLB-004", "crit", "Offline"], ["WS-TLB-005", "crit", "Offline"], ["WS-TLB-006", "crit", "Offline"], ["PRN-TLB-03", "crit", "Offline"]];
const FACTS = `<dl><dt>Type</dt><dd>Switch · Cisco Catalyst 9200-24P</dd><dt>Locatie</dt><dd>Distributiecentrum Tilburg</dd><dt>Netwerk</dt><dd class="num">TLB-Beheer · 10.20.30.0/24 · VLAN 130</dd><dt>IP-adres</dt><dd class="num">10.20.30.12</dd><dt>Firmware</dt><dd>IOS XE 17.3 ${status("warn", "verouderd")}</dd><dt>Uplink</dt><dd>SW-TLB-CORE-01 · poort gi1/0/12 ${status("crit", "down")}</dd><dt>Garantie</dt><dd>${status("warn", "verlopen sinds 03-2026")}</dd><dt>Eigenaar</dt><dd>Netwerkteam · Logistiek</dd></dl>`;
const DETAIL = {
  a: () => `<div class="h"><h1>SW-TLB-02</h1>${status("crit", "Offline sinds 11:24 (3 u 10 min)")}<span class="sp" style="flex:1"></span><span class="btn">Bewerken</span><span class="btn">Onderhoud plannen</span></div>
<div class="tabs"><span class="on">Overzicht</span><span>Metingen</span><span>Verbindingen</span><span>Software</span><span>Gebeurtenissen</span><span>Geschiedenis</span></div>
<div class="grid2"><div style="display:grid;gap:1rem"><div class="panel"><header>CPU en verkeer <small>24 uur · geen gegevens sinds 11:24</small></header><div class="pad">${line(swTraffic, { max: 160 })}</div><div class="legend"><span><i style="background:var(--c1)"></i>Verkeer Mb/s</span><span>Laatste waarde 52 Mb/s om 11:20</span></div></div>
<div class="panel"><header>Gebeurtenissen</header><table><tbody>${SWITCH_EVENTS.map((e) => `<tr><td class="num muted" style="width:60px">${e.time}</td><td>${status(e.sev)}</td><td>${e.text}</td></tr>`).join("")}</tbody></table></div></div>
<div style="display:grid;gap:1rem;align-content:start"><div class="panel"><header>Gegevens</header><div class="pad">${FACTS}</div></div><div class="panel"><header>Getroffen apparaten <small>4</small></header><table><tbody>${DEPENDENTS.map(([n, s, l]) => `<tr><td><a>${n}</a></td><td>${status(s, l)}</td></tr>`).join("")}</tbody></table></div></div></div>`,
  b: () => `<p class="muted" style="margin:0 0 .4rem"><a>Apparaten</a> / SW-TLB-02</p><div class="h"><h1>SW-TLB-02</h1><p>Switch in Distributiecentrum Tilburg</p></div>
<div class="summary">${status("crit", "")}<div><div class="big">Offline sinds 11:24</div><div class="muted">Geen heartbeat meer. De poort op SW-TLB-CORE-01 is down; 4 apparaten erachter zijn onbereikbaar. Controleer eerst voeding en kabel.</div></div></div>
<section class="cols"><div><h2>Gegevens</h2>${FACTS}</div><div><h2>Getroffen apparaten <small>4</small></h2><div class="issues">${DEPENDENTS.map(([n, s, l]) => `<div class="issue" style="grid-template-columns:1fr auto">${n}${status(s, l)}</div>`).join("")}</div></div></section>
<section><h2>Verkeer <small>24 uur · stopt om 11:24</small></h2><div class="box">${line(swTraffic, { max: 160 })}</div></section>`,
  c: () => `<div class="grid"><div class="p s3 tile-crit"><h2>Status</h2><div class="big" style="font-size:26px">Offline</div><div class="muted">sinds 11:24 · 3 u 10 min</div></div>
<div class="p s3 tile-crit"><h2>Getroffen</h2><div class="big">4<small>apparaten</small></div></div><div class="p s3 tile-warn"><h2>Firmware</h2><div class="big" style="font-size:22px">IOS XE 17.3</div><div class="muted">${status("warn", "verouderd")}</div></div><div class="p s3 tile-unk"><h2>Laatste meting</h2><div class="big" style="font-size:22px">11:20</div><div class="muted">52 Mb/s · CPU 14%</div></div>
<div class="p s8"><h2>Verkeer <span>Mb/s · 24 uur</span></h2>${line(swTraffic, { max: 160 })}<h2 style="margin-top:.75rem">CPU <span>%</span></h2>${line(swCpu, { max: 100, cls: "ln-b" })}</div>
<div class="p s4"><h2>Gegevens</h2>${FACTS}</div>
<div class="p s6"><h2>Getroffen apparaten</h2><table><tbody>${DEPENDENTS.map(([n, s, l]) => `<tr><td><a>${n}</a></td><td>${status(s, l)}</td></tr>`).join("")}</tbody></table></div>
<div class="p s6"><h2>Gebeurtenissen</h2><div class="feed">${SWITCH_EVENTS.map((e) => `<div><time>${e.time}</time><span>${status(e.sev, "")} ${e.text}</span></div>`).join("")}</div></div></div>`,
};

const SCREENS = { dashboard: DASH, tabel: TABLE, detail: DETAIL };
const files = [];
for (const [dir, info] of Object.entries(DIRECTIONS)) {
  for (const mode of info.modes) {
    for (const [screen, perDir] of Object.entries(SCREENS)) {
      const make = perDir[dir];
      if (mode !== info.modes[0] && screen !== "dashboard") continue; // tweede modus alleen voor het dashboard
      const html = `<!DOCTYPE html><html lang="nl" class="${mode}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${info.name} · ${screen} · ${mode}</title>
<style>:root{${TOKENS[dir][mode]};${TOKENS[dir].extra}}${BASE_CSS}${CSS[dir]}</style></head><body>${chrome(dir, screen, make())}</body></html>`;
      const file = `${dir}-${screen}-${mode}.html`;
      writeFileSync(join(OUT, file), html);
      files.push(file);
    }
  }
}
writeFileSync(join(OUT, "index.json"), JSON.stringify(files, null, 2));
console.log(files.join("\n"));
