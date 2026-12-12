"use client";
import { useState } from "react";
import { saveFeedback } from "../actions";
import { useHydrated } from "@/components/useHydrated";
import { useT } from "@/components/I18nProvider";
import { Spinner } from "@/components/Loader";
import { activity } from "@/lib/activity";
import { m } from "@/lib/i18n";

type Turn = { q: string; a: string; rated?: boolean };
const EXAMPLES = [m("Welke risico’s hebben de hoogste prioriteit?"), m("Wat gebeurt er als de firewall uitvalt?"), m("Welke componenten hebben geen eigenaar?"), m("Geef een overzicht van mijn kritieke infrastructuur")];
/** Het label staat in de taal van het antwoord; een risico krijgt een eigen kleur. */
const LABEL = /^[-\s]*(Feit|Risico|Aanbeveling|Fact|Risk|Recommendation):\s*(.*)$/;
const RISK = new Set(["Risico", "Risk"]);

function Lines({ text }: { text: string }) {
  return <>{text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const hit = l.replace(/\*\*/g, "").match(LABEL);
    return <p key={i} className="my-1">{hit ? <><span className={`tag mr-2 ${RISK.has(hit[1]) ? "tag-wa" : ""}`}>{hit[1]}</span>{hit[2]}</> : l}</p>;
  })}</>;
}

export default function Chat() {
  const t = useT();
  const [msgs, setMsgs] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = useHydrated();

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true); setQ("");
    let a = "";
    try {
      const r = await activity.track(fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) }));
      const j = await r.json();
      a = j.answer ?? t("Risico: {error}", { error: j.error ?? (r.ok ? t("onbekende fout") : t("de assistent kon het verzoek niet verwerken")) });
    } catch { a = t("Risico: de assistent is niet bereikbaar."); }
    setMsgs((list) => [...list, { q: question, a }]); setBusy(false);
  }
  async function rate(i: number, rating: 1 | -1) {
    const result = await saveFeedback(msgs[i].q, msgs[i].a, rating);
    if (result.ok) setMsgs((list) => list.map((x, j) => (j === i ? { ...x, rated: true } : x)));
  }

  return (
    <section className="panel max-w-4xl" aria-label={t("Gesprek met de assistent")}>
      <div className="panel-body border-b border-ln">
        <p className="section-kicker">{t("Voorbeeldvragen")}</p>
        <div className="mt-2 flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} className="btn" disabled={!ready} onClick={() => ask(t(e))}>{t(e)}</button>)}</div>
      </div>
      <div className="chat-log" aria-live="polite">
        {!msgs.length && !busy && <p className="px-4 py-6 text-sm text-mu">{t("Nog geen vragen gesteld.")}</p>}
        {msgs.map((turn, i) => (
          <div key={i} className="chat-turn">
            <div className="chat-q"><span className="section-kicker">{t("Vraag")}</span><p>{turn.q}</p></div>
            <div className="chat-a"><span className="section-kicker">{t("Antwoord")}</span><div className="text-sm"><Lines text={turn.a} /></div>
              {!turn.rated ? <div className="mt-2 flex gap-2"><button className="btn" onClick={() => rate(i, 1)}>{t("Nuttig")}</button><button className="btn" onClick={() => rate(i, -1)}>{t("Niet nuttig")}</button></div>
                : <p className="mt-2 text-xs text-mu">{t("Bedankt voor je feedback.")}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="px-4 py-3 text-sm text-mu"><Spinner className="mr-2" />{t("Even denken…")}</p>}
      </div>
      <form className="flex gap-2 border-t border-ln bg-sf2 p-3" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input bg-sf" placeholder={t("Stel een vraag over je IT-omgeving")} aria-label={t("Vraag")} maxLength={500} />
        <button className="btn-primary" disabled={!ready || busy}>{t("Vraag§knop")}</button>
      </form>
    </section>
  );
}
