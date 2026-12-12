import type { ReactNode } from "react";

/**
 * De kop van een pagina (docs/DESIGN.md §13): titel, één zin uitleg, eventueel context in mono en acties rechts.
 * `section` is de groep in de navigatie (ADR 0019), klein in mono boven de titel.
 * `sub` is de lichtere kop van een onderdeel binnen tabbladen (Infrastructuur, Alerts); die gebruikt een h2.
 */
export default function PageHeader({ title, section, description, meta, actions, sub = false }: { title: ReactNode; section?: string; description?: ReactNode; meta?: ReactNode; actions?: ReactNode; sub?: boolean }) {
  return <header className={sub ? "page-sub" : "page-heading"}>
    <div className="min-w-0">
      {section && !sub && <p className="page-kicker">{section}</p>}
      {sub ? <h2>{title}</h2> : <h1>{title}</h1>}
      {description && <p className="page-lead">{description}</p>}
      {meta && <div className="page-meta">{meta}</div>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}
