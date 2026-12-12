import type { ReactElement } from "react";

/**
 * Iconen voor het thema Windows Vista Aero (ADR 0020): gekleurd, met een verloop uit AeroDefs, een donkere
 * omtrek en een glansvlak. Zelfde raster (24 px) en dezelfde betekenis als de lijniconen in Icon.tsx; alleen
 * zichtbaar wanneer <html> de klasse vista heeft. Bedieningstekens (pijlen, plus, menu) blijven lijniconen.
 */
const EDGE = { blue: "#0e4a8f", green: "#1f6a17", red: "#8f150b", orange: "#8a2d02", amber: "#8a5a00", gold: "#85620a", teal: "#0d6067", steel: "#3c4b5e", paper: "#5f7286" };
const gloss = { fill: "#fff", fillOpacity: 0.34, stroke: "none" } as const;
const glyph = { stroke: "#fff", strokeWidth: 2.3, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Ball({ color, glyphs }: { color: "blue" | "green" | "red" | "orange" | "steel"; glyphs: ReactElement }) {
  return <>
    <circle cx="12" cy="12" r="9" fill={`url(#nxa-${color})`} stroke={EDGE[color]} />
    <ellipse cx="12" cy="7.6" rx="6.2" ry="3.6" {...gloss} />
    {glyphs}
  </>;
}

const monitor = <>
  <rect x="2.5" y="3.5" width="19" height="13" rx="1.6" fill="url(#nxa-steel)" stroke={EDGE.steel} />
  <rect x="4" y="5" width="16" height="10" rx=".6" fill="url(#nxa-screen)" stroke="none" />
  <path d="M4 5h16v3.4C14 9.6 9 10 4 11.6z" {...gloss} fillOpacity={0.26} />
  <path d="M10.5 16.5h3l.6 2.5h-4.2z" fill="url(#nxa-steel)" stroke={EDGE.steel} />
  <rect x="7" y="19" width="10" height="2" rx="1" fill="url(#nxa-steel)" stroke={EDGE.steel} />
</>;

export const AERO: Partial<Record<string, ReactElement>> = {
  overview: <>
    <rect x="3" y="3" width="8" height="8" rx="1.6" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <rect x="13" y="3" width="8" height="8" rx="1.6" fill="url(#nxa-green)" stroke={EDGE.green} />
    <rect x="3" y="13" width="8" height="8" rx="1.6" fill="url(#nxa-amber)" stroke={EDGE.amber} />
    <rect x="13" y="13" width="8" height="8" rx="1.6" fill="url(#nxa-teal)" stroke={EDGE.teal} />
    <rect x="4" y="4" width="6" height="3.2" rx="1" {...gloss} /><rect x="14" y="4" width="6" height="3.2" rx="1" {...gloss} />
    <rect x="4" y="14" width="6" height="3.2" rx="1" {...gloss} /><rect x="14" y="14" width="6" height="3.2" rx="1" {...gloss} />
  </>,
  devices: monitor,
  monitor,
  topology: <>
    <path d="M6 6.5h12M6.5 8.5L11 15.5M17.5 8.5L13 15.5" stroke="#56708d" strokeWidth="1.4" fill="none" />
    <circle cx="5.5" cy="6.5" r="3.2" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <circle cx="18.5" cy="6.5" r="3.2" fill="url(#nxa-green)" stroke={EDGE.green} />
    <circle cx="12" cy="18" r="3.4" fill="url(#nxa-amber)" stroke={EDGE.amber} />
    <ellipse cx="5.5" cy="5.3" rx="2" ry="1.1" {...gloss} fillOpacity={0.6} />
    <ellipse cx="18.5" cy="5.3" rx="2" ry="1.1" {...gloss} fillOpacity={0.6} />
    <ellipse cx="12" cy="16.7" rx="2.1" ry="1.1" {...gloss} fillOpacity={0.6} />
  </>,
  bell: <>
    <path d="M12 3.2c-3.4 0-5.6 2.6-5.6 6.2v4.2L4.6 16.4v1.1h14.8v-1.1l-1.8-2.8V9.4c0-3.6-2.2-6.2-5.6-6.2z" fill="url(#nxa-gold)" stroke={EDGE.gold} />
    <circle cx="12" cy="19.4" r="1.9" fill="url(#nxa-gold)" stroke={EDGE.gold} />
    <path d="M9 5.6c-1 .9-1.5 2.2-1.5 3.8v3" stroke="#fff" strokeOpacity=".8" strokeWidth="1.2" fill="none" strokeLinecap="round" />
  </>,
  shield: <>
    <path d="M12 2.5L4 5.5V11h8z" fill="url(#nxa-blue)" stroke="none" />
    <path d="M12 2.5l8 3V11h-8z" fill="url(#nxa-amber)" stroke="none" />
    <path d="M4 11c0 5 3.5 8.8 8 10.5V11z" fill="url(#nxa-amber)" stroke="none" />
    <path d="M20 11c0 5-3.5 8.8-8 10.5V11z" fill="url(#nxa-blue)" stroke="none" />
    <path d="M12 3.6L5 6.2v4.3h14V6.2z" {...gloss} fillOpacity={0.28} />
    <path d="M12 2.5L20 5.5V11C20 16 16.5 19.8 12 21.5 7.5 19.8 4 16 4 11V5.5z" fill="none" stroke="#2a3f5c" />
  </>,
  automation: <>
    <path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5" stroke={EDGE.green} strokeWidth="3.6" fill="none" />
    <path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5" stroke="url(#nxa-green)" strokeWidth="2.2" fill="none" />
    <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5" stroke={EDGE.blue} strokeWidth="3.6" fill="none" />
    <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5" stroke="url(#nxa-blue)" strokeWidth="2.2" fill="none" />
  </>,
  chat: <>
    <path d="M3.5 4.5h17A1.5 1.5 0 0 1 22 6v9a1.5 1.5 0 0 1-1.5 1.5H10l-5 4v-4H3.5A1.5 1.5 0 0 1 2 15V6a1.5 1.5 0 0 1 1.5-1.5z" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <path d="M3.4 5.6h17.2v3.6C15 10.6 9 10.6 3.4 9.2z" {...gloss} />
    <circle cx="8" cy="11.2" r="1.2" fill="#fff" stroke="none" /><circle cx="12" cy="11.2" r="1.2" fill="#fff" stroke="none" /><circle cx="16" cy="11.2" r="1.2" fill="#fff" stroke="none" />
  </>,
  audit: <>
    <path d="M6 2.5h9l4 4v15H6z" fill="url(#nxa-paper)" stroke={EDGE.paper} />
    <path d="M15 2.5v4h4" fill="#cfdae6" stroke={EDGE.paper} />
    <path d="M8.5 10h8M8.5 13h8M8.5 16h5.5" stroke="#3a7bd5" strokeWidth="1.2" fill="none" />
  </>,
  users: <>
    <circle cx="16" cy="7.5" r="3" fill="url(#nxa-green)" stroke={EDGE.green} />
    <path d="M11.5 19c.4-3.6 2.4-5.5 4.5-5.5s4.1 1.9 4.5 5.5z" fill="url(#nxa-green)" stroke={EDGE.green} />
    <circle cx="9" cy="8.5" r="3.4" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <path d="M3 21c.5-4.2 3-6.5 6-6.5s5.5 2.3 6 6.5z" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <ellipse cx="9" cy="7.2" rx="2.1" ry="1.2" {...gloss} fillOpacity={0.55} />
    <ellipse cx="16" cy="6.4" rx="1.8" ry="1" {...gloss} fillOpacity={0.55} />
  </>,
  key: <>
    <path d="M11.4 12.4L4 19.8V21h2.8v-1.8h1.8v-1.8h1.8l2.6-2.6z" fill="url(#nxa-gold)" stroke={EDGE.gold} />
    <circle cx="15" cy="9" r="5" fill="url(#nxa-gold)" stroke={EDGE.gold} />
    <circle cx="16.4" cy="7.6" r="1.4" fill="#fff8dc" stroke={EDGE.gold} />
    <path d="M11.6 8.2a3.6 3.6 0 0 1 2.6-3" stroke="#fff" strokeOpacity=".85" strokeWidth="1.1" fill="none" strokeLinecap="round" />
  </>,
  settings: <>
    <circle cx="12" cy="12" r="7.3" fill="none" stroke={EDGE.steel} strokeWidth="4.4" strokeDasharray="3.4 2.33" strokeDashoffset=".25" strokeLinecap="butt" />
    <circle cx="12" cy="12" r="7.3" fill="none" stroke="url(#nxa-steel)" strokeWidth="3.2" strokeDasharray="2.9 2.83" strokeLinecap="butt" />
    <circle cx="12" cy="12" r="5.9" fill="url(#nxa-steel)" stroke={EDGE.steel} />
    <circle cx="12" cy="12" r="2.4" fill="url(#nxa-glass)" stroke={EDGE.steel} />
    <path d="M8.2 10a4.2 4.2 0 0 1 2.4-2.6" stroke="#fff" strokeOpacity=".85" strokeWidth="1" fill="none" strokeLinecap="round" />
  </>,
  server: <>
    <rect x="4" y="3" width="16" height="8" rx="1.4" fill="url(#nxa-steel)" stroke={EDGE.steel} />
    <rect x="4" y="13" width="16" height="8" rx="1.4" fill="url(#nxa-steel)" stroke={EDGE.steel} />
    <rect x="5" y="4" width="14" height="3" rx="1" {...gloss} fillOpacity={0.5} /><rect x="5" y="14" width="14" height="3" rx="1" {...gloss} fillOpacity={0.5} />
    <path d="M11 7.3h6M11 17.3h6" stroke="#2a3644" strokeWidth="1.2" fill="none" />
    <circle cx="7.5" cy="7.2" r="1.15" fill="#4cff7a" stroke={EDGE.green} strokeWidth=".6" />
    <circle cx="7.5" cy="17.2" r="1.15" fill="#4cff7a" stroke={EDGE.green} strokeWidth=".6" />
  </>,
  hardware: <>
    <path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3" stroke="#8796a8" strokeWidth="1.4" fill="none" />
    <rect x="6" y="6" width="12" height="12" rx="1.2" fill="url(#nxa-chip)" stroke="#1f2a36" />
    <rect x="9" y="9" width="6" height="6" rx=".6" fill="url(#nxa-gold)" stroke={EDGE.gold} strokeWidth=".6" />
    <rect x="7" y="7" width="10" height="3.4" rx=".8" {...gloss} fillOpacity={0.18} />
  </>,
  network: <>
    <circle cx="12" cy="12" r="9" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <path d="M7 7.5c1.5-.8 3 0 3.2 1.4.2 1.2-1 1.6-.8 2.8.2 1.1 1.6 1.4 1.2 2.7-.4 1.3-2 1.4-2.8 2.6-1.4-1-2.6-2.8-2.9-4.7C4.7 10.4 5.4 8.4 7 7.5zM13.5 5.2c1.8.3 3.6 1.3 4.6 2.9-.8.5-1.9.2-2.5 1-.6.7 0 1.8-.6 2.5-.7.7-1.9.3-2.3-.6-.4-.9.4-1.8.1-2.7-.3-1-1.5-1.3-1.5-2.3 0-.5 1.4-.9 2.2-.8z" fill="url(#nxa-green)" stroke={EDGE.green} strokeWidth=".6" />
    <ellipse cx="12" cy="7.4" rx="6.4" ry="3.8" {...gloss} fillOpacity={0.32} />
  </>,
  search: <>
    <path d="M15.2 15.2l5 5" stroke="#2a3644" strokeWidth="3.6" fill="none" />
    <path d="M15.2 15.2l5 5" stroke="#8796a8" strokeWidth="1.6" fill="none" />
    <circle cx="10" cy="10" r="6.2" fill="url(#nxa-glass)" stroke={EDGE.steel} strokeWidth="1.8" />
    <path d="M6.8 8.6a3.6 3.6 0 0 1 2.6-2.4" stroke="#fff" strokeWidth="1.2" fill="none" />
  </>,
  ok: <Ball color="green" glyphs={<path d="M7.5 12.3l3 3 6-6.3" {...glyph} />} />,
  critical: <Ball color="red" glyphs={<path d="M9 9l6 6M15 9l-6 6" {...glyph} />} />,
  info: <Ball color="blue" glyphs={<><path d="M12 11v5.5" {...glyph} /><circle cx="12" cy="7.6" r="1.4" fill="#fff" stroke="none" /></>} />,
  unknown: <Ball color="steel" glyphs={<><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4" {...glyph} stroke="#24364b" strokeWidth={2} /><circle cx="12" cy="17" r="1.2" fill="#24364b" stroke="none" /></>} />,
  logout: <Ball color="orange" glyphs={<><path d="M12 6.8v5" {...glyph} /><path d="M8.4 9a4.8 4.8 0 1 0 7.2 0" {...glyph} strokeWidth={2} /></>} />,
  warning: <>
    <path d="M12 3.2c.5 0 .9.3 1.2.8l8.3 14.6c.6 1-.2 2.2-1.3 2.2H3.8c-1.1 0-1.9-1.2-1.3-2.2L10.8 4c.3-.5.7-.8 1.2-.8z" fill="url(#nxa-amber)" stroke={EDGE.amber} />
    <path d="M12 4.8L5.8 15.4c3.6-1.5 8.8-1.5 12.4 0z" {...gloss} fillOpacity={0.3} />
    <path d="M12 9v5" stroke="#1e1e1e" strokeWidth="2.2" fill="none" />
    <circle cx="12" cy="17.3" r="1.25" fill="#1e1e1e" stroke="none" />
  </>,
  sun: <>
    <path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8" stroke="#e39b00" strokeWidth="1.8" fill="none" />
    <circle cx="12" cy="12" r="5" fill="url(#nxa-gold)" stroke="#a36b00" />
    <ellipse cx="12" cy="10.2" rx="3.2" ry="1.9" {...gloss} fillOpacity={0.5} />
  </>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="url(#nxa-moon)" stroke="#2c4870" />,
  clock: <>
    <circle cx="12" cy="12" r="9" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <circle cx="12" cy="12" r="6.6" fill="url(#nxa-paper)" stroke={EDGE.blue} strokeWidth=".6" />
    <path d="M12 7.5V12l3 2" stroke="#1e2a38" strokeWidth="1.5" fill="none" />
    <ellipse cx="12" cy="6" rx="5" ry="2.2" {...gloss} fillOpacity={0.4} />
  </>,
  location: <>
    <path d="M12 21.5s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" fill="url(#nxa-red)" stroke={EDGE.red} />
    <ellipse cx="12" cy="7" rx="4.3" ry="2.6" {...gloss} />
    <circle cx="12" cy="10" r="2.3" fill="#fff" stroke={EDGE.red} strokeWidth=".6" />
  </>,
  window: <>
    <rect x="2.5" y="4" width="19" height="16" rx="2" fill="url(#nxa-blue)" stroke={EDGE.blue} />
    <path d="M3.5 5h17v2.6h-17z" {...gloss} />
    <rect x="4.5" y="8" width="15" height="10.5" rx=".5" fill="url(#nxa-paper)" stroke={EDGE.paper} strokeWidth=".6" />
    <rect x="16.2" y="5.1" width="3.8" height="2.1" rx=".5" fill="url(#nxa-red)" stroke={EDGE.red} strokeWidth=".5" />
  </>,
};
