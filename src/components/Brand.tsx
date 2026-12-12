type BrandProps = {
  className?: string;
};

export default function Brand({ className = "" }: BrandProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        aria-hidden="true"
        className="brand-mark h-7 w-7 shrink-0"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="36" height="36" rx="8" className="fill-ac" />
        <path d="M11 11L18 18L25 11M18 18V25" stroke="var(--sf)" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="11" cy="11" r="3" className="fill-acs stroke-sf" strokeWidth="1.5" />
        <circle cx="25" cy="11" r="3" className="fill-acs stroke-sf" strokeWidth="1.5" />
        <circle cx="18" cy="25" r="3" className="fill-acs stroke-sf" strokeWidth="1.5" />
      </svg>
      <span className="brand-word">NEXORA</span>
    </div>
  );
}
