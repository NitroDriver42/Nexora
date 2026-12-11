import type { ReactNode } from "react";

/**
 * De kop van een pagina (docs/DESIGN.md §13): titel, één zin uitleg, eventueel context in mono en acties rechts.
 * `sub` is de lichtere kop van een onderdeel binnen tabbladen (Infrastructuur, Alerts); die gebruikt een h2.
 */
export default function PageHeader({ title, description, meta, actions, sub = false }: { title: ReactNode; description?: ReactNode; meta?: ReactNode; actions?: ReactNode; sub?: boolean }) {
  return <header className={sub ? "page-sub" : "page-heading"}>
    <div className="min-w-0">
      {sub ? <h2>{title}</h2> : <h1>{title}</h1>}
      {description && <p className="page-lead">{description}</p>}
      {meta && <div className="page-meta">{meta}</div>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}
