import type { CSSProperties } from "react";

/**
 * De laadindicator van NEXORA (ADR 0022): het netwerk uit het logo, dat zijn drie knooppunten om de beurt meet,
 * binnen een meetschaal met een meelopende wijzer. Kleuren en beweging staan in globals.css (§ Laadindicator).
 * Altijd decoratief: de tekst ernaast of een role="status" zegt wat er gebeurt.
 */
const HUB = { x: 32, y: 32.5 };
const NODES = [
  { x: 21, y: 21.5 },
  { x: 43, y: 21.5 },
  { x: 32, y: 43.5 },
];

export function NexoraLoader({ size = 64 }: { size?: number }) {
  return (
    <svg className="nx-loader" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle className="nx-loader-scale" cx="32" cy="32" r="29" pathLength={100} />
      <g className="nx-loader-sweep">
        <circle className="nx-loader-trail" cx="32" cy="32" r="24.5" pathLength={100} />
        <circle className="nx-loader-arc" cx="32" cy="32" r="24.5" pathLength={100} />
      </g>
      <path className="nx-loader-links" d={NODES.map((node) => `M${HUB.x} ${HUB.y}L${node.x} ${node.y}`).join("")} />
      {NODES.map((node, index) => <circle key={`p${index}`} className="nx-loader-pulse" cx={HUB.x} cy={HUB.y} r="1.9"
        style={{ "--dx": `${node.x - HUB.x}px`, "--dy": `${node.y - HUB.y}px`, "--i": index } as CSSProperties} />)}
      {NODES.map((node, index) => <circle key={`n${index}`} className="nx-loader-node" cx={node.x} cy={node.y} r="4"
        style={{ "--i": index } as CSSProperties} />)}
      <circle className="nx-loader-hub" cx={HUB.x} cy={HUB.y} r="2.5" />
    </svg>
  );
}

/** Kleine variant voor in een regel tekst of een knop; neemt de tekstkleur over. */
export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`nx-spin ${className}`} aria-hidden="true" />;
}
