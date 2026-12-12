"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import { localHits, normaliseQuery, type SearchHit } from "@/lib/search";
import type { Role } from "@/lib/types";
import { useT } from "@/components/I18nProvider";
import { Spinner } from "@/components/Loader";
import { activity, leavesPage } from "@/lib/activity";

/** Globaal zoeken (Ctrl+K): apparaten, software, pagina's en snelle acties. Volledig met het toetsenbord te bedienen. */
export default function Search({ role }: { role: Role }) {
  const router = useRouter();
  const t = useT();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; hits: SearchHit[]; error?: string }>({ q: "", hits: [] });
  const [active, setActive] = useState(0);

  // De inhoud bestaat alleen als het venster open is.
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => { if (isOpen && !dialog.current?.open) dialog.current?.showModal(); }, [isOpen]);
  useEffect(() => {
    const open = () => setIsOpen(true);
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = normaliseQuery(query);
  useEffect(() => {
    if (!q) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await activity.track(fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: abort.signal, redirect: "manual", cache: "no-store" }));
        if (response.type === "opaqueredirect" || response.status === 401) {
          // Sessie voorbij: volledig laden, zodat er niets van de vorige sessie in de clientcache blijft.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/login");
          return;
        }
        if (!response.ok) throw new Error();
        setFound({ q, hits: (await response.json() as { hits: SearchHit[] }).hits });
      } catch {
        if (!abort.signal.aborted) setFound({ q, hits: [], error: t("Zoeken in de inventaris lukt nu niet. Probeer het opnieuw.") });
      }
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [q, t]);

  const searching = !!q && found.q !== q;
  // Tijdens het typen blijven de vorige resultaten staan; dat knippert niet.
  const hits = [...(q ? found.hits : []), ...localHits(query, role, t)];
  const selected = hits.length ? Math.min(active, hits.length - 1) : -1;
  const groups = hits.reduce<{ name: SearchHit["group"]; items: { hit: SearchHit; index: number }[] }[]>((all, hit, index) => {
    const last = all.at(-1);
    if (last?.name === hit.group) last.items.push({ hit, index }); else all.push({ name: hit.group, items: [{ hit, index }] });
    return all;
  }, []);

  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [selected, hits.length]);

  const onClose = () => { setIsOpen(false); setQuery(""); setFound({ q: "", hits: [] }); setActive(0); };
  const go = (hit: SearchHit | undefined) => { if (!hit) return; dialog.current?.close(); if (leavesPage(hit.href, window.location.href)) activity.startNavigation(); router.push(hit.href); };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const move = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (move && hits.length) { event.preventDefault(); setActive((selected + move + hits.length) % hits.length); }
    else if (event.key === "Enter") { event.preventDefault(); if (!searching) go(hits[selected]); }
  };
  const status = found.error && found.q === q ? found.error : searching ? t("Zoeken…") : !hits.length && query.trim() ? t("Niets gevonden voor “{q}”.", { q: query.trim() }) : query.trim().length === 1 ? t("Typ nog een teken om in de inventaris te zoeken.") : "";

  return <>
    <button type="button" className="search-open" onClick={() => setIsOpen(true)} aria-keyshortcuts="Control+K" aria-haspopup="dialog">
      <Icon name="search" /><span className="search-open-text">{t("Zoeken")}</span> <kbd>Ctrl K</kbd>
    </button>
    <dialog ref={dialog} className="search-dialog" aria-label={t("Zoeken in NEXORA")} onClose={onClose} onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
      {isOpen && <><div className="search-field">
        <Icon name="search" />
        <input value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={onKeyDown} maxLength={100} placeholder={t("Naam, IP, MAC, serienummer, software of pagina")}
          type="text" autoComplete="off" spellCheck={false} role="combobox" aria-label={t("Zoekterm")} aria-expanded={hits.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={selected >= 0 ? `${id}-${selected}` : undefined} />
        <button type="button" className="search-close" onClick={() => dialog.current?.close()}>{t("Sluiten")}</button>
      </div>
      <div className="search-results" ref={list} id={`${id}-list`} role="listbox" aria-label={t("Resultaten")}>
        {groups.map((group) => <div key={group.name} role="group" aria-labelledby={`${id}-${group.name}`}>
          <p id={`${id}-${group.name}`} className="search-group">{t(group.name)}</p>
          {group.items.map(({ hit, index }) => <div key={`${hit.href}-${hit.title}`} id={`${id}-${index}`} role="option" aria-selected={index === selected} className="search-hit"
            onPointerMove={() => { if (index !== selected) setActive(index); }} onClick={() => go(hit)}>
            <span className="search-title">{hit.title}</span>{hit.detail && <span className="search-detail">{hit.detail}</span>}
          </div>)}
        </div>)}
      </div>
      <p className="search-status" role="status">{searching && <Spinner className="mr-2" />}{status}</p></>}
    </dialog>
  </>;
}
