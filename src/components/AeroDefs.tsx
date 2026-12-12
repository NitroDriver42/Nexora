/**
 * Gedeelde verlopen voor de iconen van het thema Windows Vista Aero (ADR 0020). Eén keer per pagina,
 * in de root-layout; Icon verwijst ernaar met url(#nxa-…). Niet met display:none verbergen: dan
 * tekenen browsers de verlopen niet. De kleuren staan hier omdat ze bij de iconen horen, niet bij het thema.
 */
const GRADIENTS: Record<string, [string, string, string]> = {
  blue: ["#b5e0ff", "#4d9fe8", "#1557ad"],
  green: ["#c6f5a6", "#57c443", "#22801a"],
  red: ["#ffb3a6", "#ea4a35", "#a3160b"],
  orange: ["#ffd0a1", "#f2741f", "#b03c06"],
  amber: ["#fff0a6", "#f7c331", "#d08a06"],
  gold: ["#fff4c2", "#f3c74a", "#b98507"],
  teal: ["#b9f6f1", "#33c6c0", "#0f7f86"],
  steel: ["#f4f7fa", "#c3ceda", "#7d8ea3"],
  screen: ["#5fb0ff", "#1f6cc4", "#0b2f66"],
  chip: ["#5d6e83", "#354457", "#1c2633"],
  paper: ["#ffffff", "#f4f7fb", "#dbe4ee"],
  glass: ["#f1faff", "#bfe2fa", "#7fbce8"],
  moon: ["#f3f8ff", "#c9daf2", "#8eabd6"],
};

export default function AeroDefs() {
  return <svg aria-hidden="true" focusable="false" className="aero-defs" width="0" height="0">
    <defs>
      {Object.entries(GRADIENTS).map(([name, [top, middle, bottom]]) => <linearGradient key={name} id={`nxa-${name}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={top} />
        <stop offset=".55" stopColor={middle} />
        <stop offset="1" stopColor={bottom} />
      </linearGradient>)}
    </defs>
  </svg>;
}
