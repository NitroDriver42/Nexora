import type { NodeKind } from "@/lib/topology-model";

/**
 * Herkenbaar lijnicoon per soort knooppunt op de topologiekaart (ADR 0025). Zelfde stijl als Icon.tsx: raster van 24 px,
 * lijndikte 1,5, ronde uiteinden, currentColor. Decoratief: de soort staat altijd ook als tekst naast of in het label.
 */
const PATHS: Record<NodeKind, string> = {
  physical_server: "M4 3.5h16v7H4zM4 13.5h16v7H4zM7 7h.01M7 17h.01M11 7h6M11 17h6",
  virtual_machine: "M4 4h16v16H4zM4 4l3 3M20 4l-3 3M7 7h10v10H7z",
  network_device: "M12 3v5M5 21v-4h14v4M12 12v5M8 8h8v4H8z",
  router: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12h8M12 8v8M9.5 9.5 12 8l2.5 1.5M9.5 14.5 12 16l2.5-1.5",
  switch: "M3 7.5h18v9H3zM6.5 12h.01M9.5 12h.01M12.5 12h.01M15.5 12h.01M7 4.5 4 7.5M17 4.5l3 3",
  firewall: "M3 5h18v14H3zM3 9.7h18M3 14.3h18M8 5v4.7M15 5v4.7M11.5 9.7v4.6M6 14.3V19M17.5 14.3V19",
  access_point: "M12 20v-6M8 21h8M7.5 9.5a6.5 6.5 0 0 1 9 0M5 7a10 10 0 0 1 14 0M10 12a2.5 2.5 0 0 1 4 0",
  application: "M3 4h18v16H3zM3 8h18M6 6h.01M8.5 6h.01M7 12h5M7 15.5h8",
  service: "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  database: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  container: "M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9",
  kubernetes: "M12 3l7.5 3.6 1.9 8.1-5.2 6.5H7.8l-5.2-6.5 1.9-8.1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v6M4.5 6.6 9.3 10.6M19.5 6.6l-4.8 4",
  cloud: "M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18.5z",
  storage: "M4 5h16v4H4zM4 10h16v4H4zM4 15h16v4H4zM7 7h.01M7 12h.01M7 17h.01",
  external: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z",
  api_gateway: "M3 12h5M16 12h5M8 6h8v12H8zM11 9.5h2M11 14.5h2",
  load_balancer: "M12 4v5M12 9 5 15M12 9l7 6M12 9v6M5 15v5M12 15v5M19 15v5",
  agent: "M3 12h4l2-5 3 10 3-7 1.5 2H21",
  workstation: "M3 5h18v11H3zM8 20h8M12 16v4",
  location: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  other: "M4 4h16v16H4zM9 9h6v6H9z",
  cluster: "M7 3h14v14H7zM3 7v14h14",
};

export default function KindIcon({ kind, className = "kind-icon" }: { kind: NodeKind; className?: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className}><path d={PATHS[kind]} /></svg>;
}
