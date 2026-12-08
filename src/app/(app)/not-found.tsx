import Link from "next/link";

export default function NotFound() {
  return <div className="card"><h1>Pagina niet gevonden</h1><p className="lead">Deze pagina bestaat niet of is niet beschikbaar.</p><Link className="btn" href="/dashboard">Naar dashboard</Link></div>;
}
