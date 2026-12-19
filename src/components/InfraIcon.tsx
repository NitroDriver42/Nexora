type Props = { type: string; className?: string };

export default function InfraIcon({ type, className = "" }: Props) {
  const common = { stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  let content: React.ReactNode;
  if (type === "server" || type === "storage" || type === "database") content = <><rect x="4" y="3" width="16" height="7" rx="1.5" {...common}/><rect x="4" y="14" width="16" height="7" rx="1.5" {...common}/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6" {...common}/></>;
  else if (type === "router" || type === "firewall" || type === "network") content = <><rect x="3" y="7" width="18" height="10" rx="2" {...common}/><path d="M7 11h10M9 9l-2 2 2 2M15 9l2 2-2 2" {...common}/></>;
  else if (type === "switch") content = <><rect x="2.5" y="7" width="19" height="10" rx="2" {...common}/><path d="M6 11h.01M10 11h.01M14 11h.01M18 11h.01M6 14h.01M10 14h.01M14 14h.01M18 14h.01" {...common}/></>;
  else if (type === "access_point") content = <><path d="M12 19V12M8 20h8M7 8a7 7 0 0 1 10 0M9.5 10.5a3.5 3.5 0 0 1 5 0" {...common}/><circle cx="12" cy="12" r="1" fill="currentColor"/></>;
  else if (type === "kubernetes") content = <><path d="M12 3l7.5 3.6 1.9 8.1-5.2 6.5H7.8l-5.2-6.5 1.9-8.1z" {...common}/><circle cx="12" cy="12" r="3" {...common}/></>;
  else if (type === "load_balancer") content = <path d="M12 4v5M12 9 5 15M12 9l7 6M12 9v6M5 15v5M12 15v5M19 15v5" {...common}/>;
  else if (type === "api_gateway") content = <path d="M3 12h5M16 12h5M8 6h8v12H8zM11 9.5h2M11 14.5h2" {...common}/>;
  else if (type === "virtual_machine" || type === "container") content = <><rect x="4" y="4" width="16" height="16" rx="2" {...common}/><path d="M9 8 6.5 12 9 16M15 8l2.5 4-2.5 4" {...common}/></>;
  else content = <><rect x="3" y="4" width="18" height="15" rx="2" {...common}/><path d="M8 22h8M12 19v3" {...common}/></>;
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>{content}</svg>;
}
