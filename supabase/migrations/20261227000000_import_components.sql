-- Fase 8c (ADR 0029): apparaten importeren uit CSV.
--
-- De app rekent het plan uit (wat nieuw is, wat verandert) en laat de gebruiker het eerst zien. Deze functie
-- voert het daarna in één transactie uit: alles of niets. Ze draait met de rechten van de gebruiker
-- (security invoker), dus RLS op components blijft de eindgrens; de rolcontrole vooraf geeft alleen een
-- duidelijkere melding. Bijwerken raakt alleen de kolommen die in `patch` staan: een lege cel in het bestand
-- verandert dus nooit iets. Verwijderen kan deze functie niet.
--
-- p_rows: [{ "name": "SRV-01", "patch": {...} }]  nieuw apparaat
--         [{ "id": "<uuid>",   "patch": {...} }]  bestaand apparaat van deze organisatie

create or replace function public.import_components(p_org uuid, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_patch jsonb;
  v_count integer;
  v_created integer := 0;
  v_updated integer := 0;
begin
  if not app.has_role(p_org, array['admin', 'engineer']::public.member_role[]) then
    raise exception 'Je hebt alleen leesrechten.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'De import is ongeldig.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_patch := coalesce(v_row -> 'patch', '{}'::jsonb);
    if jsonb_typeof(v_patch) <> 'object' then
      raise exception 'De import is ongeldig.' using errcode = '22023';
    end if;

    if v_row ? 'id' then
      update public.components c set
        type          = case when v_patch ? 'type'          then (v_patch ->> 'type')::public.component_type else c.type end,
        criticality   = case when v_patch ? 'criticality'   then (v_patch ->> 'criticality')::public.criticality else c.criticality end,
        ip_address    = case when v_patch ? 'ip_address'    then (v_patch ->> 'ip_address')::inet else c.ip_address end,
        hostname      = case when v_patch ? 'hostname'      then v_patch ->> 'hostname' else c.hostname end,
        mac_address   = case when v_patch ? 'mac_address'   then v_patch ->> 'mac_address' else c.mac_address end,
        location      = case when v_patch ? 'location'      then v_patch ->> 'location' else c.location end,
        location_id   = case when v_patch ? 'location_id'   then (v_patch ->> 'location_id')::uuid else c.location_id end,
        os_or_version = case when v_patch ? 'os_or_version' then v_patch ->> 'os_or_version' else c.os_or_version end,
        vendor        = case when v_patch ? 'vendor'        then v_patch ->> 'vendor' else c.vendor end,
        model         = case when v_patch ? 'model'         then v_patch ->> 'model' else c.model end,
        owner_name    = case when v_patch ? 'owner_name'    then v_patch ->> 'owner_name' else c.owner_name end,
        description   = case when v_patch ? 'description'   then v_patch ->> 'description' else c.description end
      where c.id = (v_row ->> 'id')::uuid and c.org_id = p_org;
      get diagnostics v_count = row_count;
      if v_count <> 1 then
        raise exception 'Een apparaat uit de import bestaat niet meer. Controleer het bestand opnieuw.' using errcode = 'P0001';
      end if;
      v_updated := v_updated + 1;
    else
      insert into public.components (org_id, name, type, criticality, ip_address, hostname, mac_address, location, location_id,
                                     os_or_version, vendor, model, owner_name, description)
      values (
        p_org, v_row ->> 'name',
        coalesce((v_patch ->> 'type')::public.component_type, 'other'),
        coalesce((v_patch ->> 'criticality')::public.criticality, 'normal'),
        (v_patch ->> 'ip_address')::inet, v_patch ->> 'hostname', v_patch ->> 'mac_address', v_patch ->> 'location',
        (v_patch ->> 'location_id')::uuid, v_patch ->> 'os_or_version', v_patch ->> 'vendor', v_patch ->> 'model',
        v_patch ->> 'owner_name', v_patch ->> 'description');
      v_created := v_created + 1;
    end if;
  end loop;

  return jsonb_build_object('created', v_created, 'updated', v_updated);
end $$;

revoke all on function public.import_components(uuid, jsonb) from public, anon;
grant execute on function public.import_components(uuid, jsonb) to authenticated;

-- Terugdraaien: drop function public.import_components(uuid, jsonb);
