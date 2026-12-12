"use client";
import { useState } from "react";
import { saveFeedback } from "../actions";
import { useHydrated } from "@/components/useHydrated";

type Msg = { q: string; a: string; rated?: boolean };
const EXAMPLES = ["Welke risico’s hebben de hoogste prioriteit?", "Wat gebeurt er als de firewall uitvalt?", "Welke componenten hebben geen eigenaar?", "Geef een overzicht van mijn kritieke infrastructuur"];

function Lines({ text }: { text: string }) {
  return <>{text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const m = l.replace(/\*\*/g, "").match(/^[-\s]*(Feit|Risico|Aanbeveling):\s*(.*)$/);
    return <p key={i} className="my-1">{m ? <><span className={`tag mr-2 ${m[1] === "Risico" ? "tag-wa" : ""}`}>{m[1]}</span>{m[2]}</> : l}</p>;
  })}</>;
}

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = useHydrated();

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true); setQ("");
    let a = "";
    try {
      const r = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      const j = await r.json();
      a = j.answer ?? `Risico: ${j.error ?? (r.ok ? "onbekende fout" : "de assistent kon het verzoek niet verwerken")}`;
    } catch { a = "Risico: de assistent is niet bereikbaar."; }
    setMsgs((m) => [...m, { q: question, a }]); setBusy(false);
  }
  async function rate(i: number, rating: 1 | -1) {
    const result = await saveFeedback(msgs[i].q, msgs[i].a, rating);
    if (result.ok) setMsgs((m) => m.map((x, j) => (j === i ? { ...x, rated: true } : x)));
  }

  return (
    <section className="panel max-w-4xl" aria-label="Gesprek met de assistent">
      <div className="panel-body border-b border-ln">
        <p className="section-kicker">Voorbeeldvragen</p>
        <div className="mt-2 flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} className="btn" disabled={!ready} onClick={() => ask(e)}>{e}</button>)}</div>
      </div>
      <div className="chat-log" aria-live="polite">
        {!msgs.length && !busy && <p className="px-4 py-6 text-sm text-mu">Nog geen vragen gesteld.</p>}
        {msgs.map((m, i) => (
          <div key={i} className="chat-turn">
            <div className="chat-q"><span className="section-kicker">Vraag</span><p>{m.q}</p></div>
            <div className="chat-a"><span className="section-kicker">Antwoord</span><div className="text-sm"><Lines text={m.a} /></div>
              {!m.rated ? <div className="mt-2 flex gap-2"><button className="btn" onClick={() => rate(i, 1)} aria-label="Nuttig">Nuttig</button><button className="btn" onClick={() => rate(i, -1)} aria-label="Niet nuttig">Niet nuttig</button></div>
                : <p className="mt-2 text-xs text-mu">Bedankt voor je feedback.</p>}
            </div>
          </div>
        ))}
        {busy && <p className="px-4 py-3 text-sm text-mu">Even denken…</p>}
      </div>
      <form className="flex gap-2 border-t border-ln bg-sf2 p-3" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input bg-sf" placeholder="Stel een vraag over je IT-omgeving" aria-label="Vraag" maxLength={500} />
        <button className="btn-primary" disabled={!ready || busy}>Vraag</button>
      </form>
    </section>
  );
}
