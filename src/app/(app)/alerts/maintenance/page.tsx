import Link from "next/link";
import Icon from "@/components/Icon";
import Status from "@/components/Status";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { TYPES, canEdit } from "@/lib/types";
import { deviceHref } from "@/lib/routes";
import { WEEKDAYS, describeSchedule, formatDateTime } from "@/lib/alerts";
import { createWindow, deleteWindow } from "../actions";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";

type Window = {
  id: string; name: string; scope_type: string; component_id: string | null; component_type: string | null; location_id: string | null;
  recurrence: string; starts_at: string; ends_at: string | null; weekdays: number[] | null; start_time: string | null; duration_minutes: number | null;
  note: string | null; components: { name: string } | null; locations: { name: string } | null;
};
type Schedule = { id: string; active_until: string | null; next_start: string | null };

export default async function Maintenance() {
  const { supabase, orgId, role } = await getContext();
  const editor = canEdit(role);
  const [windowsResult, scheduleResult, componentsResult, locationsResult] = await Promise.all([
    supabase.from("maintenance_windows")
      .select("id,name,scope_type,component_id,component_type,location_id,recurrence,starts_at,ends_at,weekdays,start_time,duration_minutes,note,components!maintenance_windows_component_id_org_id_fkey(name),locations!maintenance_windows_location_id_org_id_fkey(name)")
      .eq("org_id", orgId).order("starts_at", { ascending: false }),
    supabase.rpc("maintenance_schedule", { p_org: orgId }),
    supabase.from("components").select("id,name").eq("org_id", orgId).neq("status", "retired").order("name").limit(1000),
    supabase.from("locations").select("id,name").eq("org_id", orgId).order("name"),
  ]);
  if (windowsResult.error || scheduleResult.error) {
    await logError("maintenance.load_failed", windowsResult.error ?? scheduleResult.error);
    throw new Error("De onderhoudsvensters konden niet worden geladen.");
  }
  const windows = (windowsResult.data ?? []) as unknown as Window[];
  const schedule = new Map(((scheduleResult.data ?? []) as Schedule[]).map((row) => [row.id, row]));
  const components = (componentsResult.data ?? []) as { id: string; name: string }[];
  const locations = (locationsResult.data ?? []) as { id: string; name: string }[];

  const target = (w: Window) => w.scope_type === "component" && w.component_id
    ? <Link href={deviceHref(w.component_id)}>{w.components?.name ?? "Onbekend apparaat"}</Link>
    : w.scope_type === "component_type" ? <>Type: {TYPES[w.component_type ?? ""] ?? w.component_type}</>
    : <>Locatie: {w.locations?.name ?? "onbekend"}</>;
  const when = (w: Window) => {
    const s = schedule.get(w.id);
    if (s?.active_until) return <Status severity="info" label={`Actief tot ${formatDateTime(s.active_until)}`} />;
    if (s?.next_start) return <span>Volgende: {formatDateTime(s.next_start)}</span>;
    if (w.ends_at && new Date(w.ends_at) < new Date()) return <span className="text-mu">Afgelopen</span>;
    return <span className="text-mu">Niet in de komende 8 dagen</span>;
  };

  return <>
    <p className="text-sm text-mu">Tijdens onderhoud worden alerts onderdrukt en gaan er geen meldingen uit. Beschikbaarheid telt onderhoud apart.
      Een apparaat met status &lsquo;In onderhoud&rsquo; telt altijd als onderhoud. Tijden zijn Nederlandse tijd.</p>

    {editor && <details className="panel" id="nieuw">
      <summary className="panel-head cursor-pointer"><span className="inline-flex items-center gap-2 font-semibold"><Icon name="plus" />Onderhoud plannen</span></summary>
      <ActionForm action={createWindow} className="grid gap-4 p-3 text-sm lg:grid-cols-2">
        <div className="space-y-3">
          <div><label htmlFor="mw-name">Naam</label><input id="mw-name" name="name" required maxLength={120} placeholder="Bijvoorbeeld: firmware-update switches" className="input mt-1" /></div>
          <div><label htmlFor="mw-target">Voor</label>
            <select id="mw-target" name="target" required className="input mt-1" defaultValue="">
              <option value="" disabled>Kies een apparaat, type of locatie</option>
              <optgroup label="Apparaat">{components.map((c) => <option key={c.id} value={`component:${c.id}`}>{c.name}</option>)}</optgroup>
              <optgroup label="Alle apparaten van type">{Object.entries(TYPES).map(([key, label]) => <option key={key} value={`type:${key}`}>{label}</option>)}</optgroup>
              {locations.length > 0 && <optgroup label="Alle apparaten op locatie">{locations.map((l) => <option key={l.id} value={`location:${l.id}`}>{l.name}</option>)}</optgroup>}
            </select></div>
          <fieldset><legend>Wanneer</legend>
            <div className="mt-1 flex flex-wrap gap-4">
              <label className="flex items-center gap-2"><input type="radio" name="recurrence" value="once" defaultChecked />Eenmalig</label>
              <label className="flex items-center gap-2"><input type="radio" name="recurrence" value="daily" />Elke dag</label>
              <label className="flex items-center gap-2"><input type="radio" name="recurrence" value="weekly" />Elke week</label>
            </div></fieldset>
          <div><label htmlFor="mw-note">Notitie (optioneel)</label><input id="mw-note" name="note" maxLength={500} className="input mt-1" /></div>
        </div>
        <div className="space-y-3">
          <fieldset className="form-group"><legend>Eenmalig</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label htmlFor="mw-starts">Begin</label><input id="mw-starts" name="starts" type="datetime-local" className="input mt-1" /></div>
              <div><label htmlFor="mw-ends">Einde</label><input id="mw-ends" name="ends" type="datetime-local" className="input mt-1" /></div>
            </div></fieldset>
          <fieldset className="form-group"><legend>Elke dag of elke week</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              <div><label htmlFor="mw-time">Begint om</label><input id="mw-time" name="start_time" type="time" defaultValue="22:00" className="input mt-1" /></div>
              <div><label htmlFor="mw-duration">Duur (minuten)</label><input id="mw-duration" name="duration" type="number" min={5} max={1440} defaultValue={120} className="input mt-1" /></div>
              <div><label htmlFor="mw-until">Tot en met (optioneel)</label><input id="mw-until" name="until" type="date" className="input mt-1" /></div>
            </div>
            <fieldset className="mt-2"><legend className="text-xs text-mu">Weekdagen (alleen bij elke week)</legend>
              <div className="mt-1 flex flex-wrap gap-3">{WEEKDAYS.map(([day, label]) => <label key={day} className="flex items-center gap-1"><input type="checkbox" name="weekdays" value={day} />{label}</label>)}</div>
            </fieldset></fieldset>
          <ActionButton className="btn-primary">Onderhoud plannen</ActionButton>
        </div>
      </ActionForm>
    </details>}

    <div className="panel overflow-x-auto"><table className="data-table min-w-[760px]">
      <thead><tr><th scope="col">Onderhoud</th><th scope="col">Voor</th><th scope="col">Rooster</th><th scope="col">Nu</th>{editor && <th scope="col"><span className="sr-only">Acties</span></th>}</tr></thead>
      <tbody>{windows.map((w) => <tr key={w.id}>
        <td><span className="font-medium">{w.name}</span>{w.note && <span className="sub">{w.note}</span>}</td>
        <td>{target(w)}</td>
        <td>{describeSchedule(w)}</td>
        <td>{when(w)}</td>
        {editor && <td><RowAction action={deleteWindow} id={w.id} label="Verwijderen" busyLabel="Bezig…" className="text-xs text-da hover:underline" confirm={`Weet je zeker dat je "${w.name}" wilt verwijderen?`} /></td>}
      </tr>)}
      {!windows.length && <tr><td colSpan={editor ? 5 : 4} className="text-mu">Er is geen onderhoud gepland.</td></tr>}
      </tbody>
    </table></div>
  </>;
}
