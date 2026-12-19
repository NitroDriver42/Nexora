import { describe, expect, it } from "vitest";
import { csvCell, csvDateTime, csvFileName, csvSeparator, parseCsv, toCsv, unescapeCell } from "@/lib/csv";
import { importPayload, importTemplateHeader, planDeviceImport, type ExistingDevice } from "@/lib/device-import";
import { translator } from "@/lib/i18n";

const nl = translator("nl");
const en = translator("en");

describe("csvCell", () => {
  it("laat gewone tekst en getallen staan", () => {
    expect(csvCell("SRV-01", ";")).toBe("SRV-01");
    expect(csvCell(42, ";")).toBe("42");
    expect(csvCell(null, ";")).toBe("");
  });
  it("zet aanhalingstekens bij scheidingsteken, aanhalingsteken, regeleinde of spaties aan de rand", () => {
    expect(csvCell("a;b", ";")).toBe('"a;b"');
    expect(csvCell("a,b", ";")).toBe("a,b");
    expect(csvCell("a,b", ",")).toBe('"a,b"');
    expect(csvCell('zei "hoi"', ";")).toBe('"zei ""hoi"""');
    expect(csvCell("regel 1\nregel 2", ";")).toBe('"regel 1\nregel 2"');
    expect(csvCell(" spatie", ";")).toBe('" spatie"');
  });
  it("maakt formules onschadelijk (CSV-injectie)", () => {
    for (const evil of ["=1+1", "+31 20", "-2+3", "@SUM(A1)", "\tx", "=HYPERLINK(\"http://x\")"]) expect(csvCell(evil, ";").replace(/^"/, "")[0]).toBe("'");
    expect(csvCell(-5, ";")).toBe("-5"); // een echt getal blijft een getal
  });
});

describe("toCsv en parseCsv", () => {
  it("begint met BOM, eindigt regels op CRLF", () => {
    const text = toCsv(["Naam", "Type"], [["A", "Server"]], ";");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text).toBe("\uFEFFNaam;Type\r\nA;Server\r\n");
  });
  it("scheidingsteken volgt de taal", () => {
    expect(csvSeparator("nl")).toBe(";");
    expect(csvSeparator("en")).toBe(",");
  });
  it("leest terug wat het schreef, ook met lastige cellen", () => {
    const rows = [["a;b", 'zei "hoi"', "regel 1\r\nregel 2", "=1+1", ""], ["é ü ß", "x", "y", "z", "w"]];
    for (const sep of [";", ",", "\t"] as const) {
      const parsed = parseCsv(toCsv(["k1", "k2", "k3", "k4", "k5"], rows, sep));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.separator).toBe(sep);
      expect(parsed.rows.slice(1).map((row) => row.map(unescapeCell))).toEqual(rows);
    }
  });
  it("herkent het scheidingsteken aan de kopregel en slaat lege regels over", () => {
    const parsed = parseCsv("name,type\n\nA,server\r\n,\nB,router");
    expect(parsed).toEqual({ ok: true, separator: ",", rows: [["name", "type"], ["A", "server"], ["B", "router"]] });
  });
  it("weigert een open aanhalingsteken, binaire inhoud en een te groot bestand", () => {
    expect(parseCsv('a;b\n"open;x')).toEqual({ ok: false, error: "Een aanhalingsteken in het bestand wordt niet afgesloten." });
    expect(parseCsv("a\u0000b")).toEqual({ ok: false, error: "Dit is geen tekstbestand." });
    expect(parseCsv("x".repeat(20), 10)).toEqual({ ok: false, error: "Het bestand is te groot." });
  });
  it("unescapeCell haalt alleen de eigen formule-escape weg", () => {
    expect(unescapeCell("'=1+1")).toBe("=1+1");
    expect(unescapeCell("'s-Hertogenbosch")).toBe("'s-Hertogenbosch");
    expect(unescapeCell("'")).toBe("'");
  });
});

describe("csvDateTime en csvFileName", () => {
  it("Nederlandse tijd in een vorm die Excel herkent", () => {
    expect(csvDateTime("2026-12-19T13:03:00Z")).toBe("2026-12-19 14:03");
    expect(csvDateTime("2026-07-01T13:03:00Z")).toBe("2026-07-01 15:03");
    expect(csvDateTime(null)).toBe("");
    expect(csvDateTime("geen datum")).toBe("");
  });
  it("de demo staat in de bestandsnaam", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(csvFileName("inventaris", "production", now)).toBe("nexora-inventaris-2026-12-19.csv");
    expect(csvFileName("inventaris", "demo", now)).toBe("nexora-demo-inventaris-2026-12-19.csv");
  });
});

const device = (over: Partial<ExistingDevice>): ExistingDevice => ({
  id: "00000000-0000-4000-8000-000000000001", name: "SRV-01", type: "server", ip_address: null, hostname: null, mac_address: null,
  location: null, location_id: null, os_or_version: null, vendor: null, model: null, criticality: "normal", owner_name: null, description: null, ...over,
});
const AMS = { id: "00000000-0000-4000-8000-0000000000aa", name: "Amsterdam DC" };

describe("planDeviceImport", () => {
  it("nieuw, bijwerken, ongewijzigd en fouten", () => {
    const existing = [
      device({ name: "SRV-01", ip_address: "10.0.0.1", owner_name: "Jan" }),
      device({ id: "00000000-0000-4000-8000-000000000002", name: "SW-01", type: "switch", mac_address: "AA:BB:CC:DD:EE:FF" }),
    ];
    const text = [
      "Naam;Type;IP-adres;Eigenaar;MAC-adres;Status",
      "srv-01;Server;10.0.0.1;Piet;;Online",      // bijwerken: alleen eigenaar; status wordt genegeerd
      "SW-01;switch;;;aa-bb-cc-dd-ee-ff;",         // ongewijzigd: MAC in andere schrijfwijze, lege cellen
      "FW-01;Firewall;10.0.0.254;;;",              // nieuw
      "BAD-01;broodrooster;999.1.1.1;;;",          // twee fouten
      ";Server;;;;",                               // naam ontbreekt
      "FW-01;Firewall;;;;",                        // dubbel in bestand
    ].join("\n");
    const plan = planDeviceImport(text, existing, [], nl);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.ignored).toEqual(["Status"]);
    expect(plan.counts).toEqual({ create: 1, update: 1, unchanged: 1, error: 3 });
    const [srv, sw, fw, bad, empty, dup] = plan.rows;
    expect(srv).toMatchObject({ row: 2, name: "SRV-01", action: "update", changes: ["owner_name"], patch: { owner_name: "Piet" } });
    expect(sw).toMatchObject({ action: "unchanged", patch: {} });
    expect(fw).toMatchObject({ action: "create", patch: { type: "firewall", ip_address: "10.0.0.254" } });
    expect(bad.errors).toEqual(["Onbekend type: broodrooster.", "Het IP-adres 999.1.1.1 is ongeldig."]);
    expect(empty.errors).toEqual(["Naam ontbreekt."]);
    expect(dup.errors).toEqual(["Deze naam staat ook al op rij 4."]);
    expect(importPayload(plan)).toEqual([
      { id: existing[0].id, patch: { owner_name: "Piet" } },
      { name: "FW-01", patch: { type: "firewall", ip_address: "10.0.0.254" } },
    ]);
  });

  it("herkent Engelse koppen en labels, databasenamen en varianten", () => {
    const plan = planDeviceImport("name,Type,ip,Importance,os\nAP-01,Access point,10.1.1.1,Critical,Ubuntu 24.04", [], [], en);
    expect(plan.ok && plan.rows[0]).toMatchObject({ action: "create", patch: { type: "access_point", ip_address: "10.1.1.1", criticality: "critical", os_or_version: "Ubuntu 24.04" } });
  });

  it("koppelt een bekende locatie en vergelijkt met wat de inventaris toont", () => {
    const linked = device({ location_id: AMS.id });
    const same = planDeviceImport("Naam;Locatie\nSRV-01;amsterdam dc", [linked], [AMS], nl);
    expect(same.ok && same.rows[0].action).toBe("unchanged");
    const free = planDeviceImport("Naam;Locatie\nSRV-01;Kantoor Utrecht", [linked], [AMS], nl);
    expect(free.ok && free.rows[0]).toMatchObject({ action: "update", changes: ["location"], patch: { location: "Kantoor Utrecht", location_id: null } });
    const link = planDeviceImport("Naam;Locatie\nSRV-01;Amsterdam DC", [device({ location: "Amsterdam DC" })], [AMS], nl);
    expect(link.ok && link.rows[0]).toMatchObject({ action: "update", patch: { location_id: AMS.id } });
    const created = planDeviceImport("Naam;Locatie\nNEW-01;Ergens", [], [AMS], nl);
    expect(created.ok && created.rows[0].patch).toEqual({ location: "Ergens" });
  });

  it("een export komt ongewijzigd terug, ook met een formule-escape", () => {
    const existing = [device({ description: "=niet uitvoeren", ip_address: "10.0.0.1" })];
    const text = toCsv(importTemplateHeader(nl), [["SRV-01", "Server", "10.0.0.1", "", "", "", "", "", "", "Normaal", "", "=niet uitvoeren"]], ";");
    const plan = planDeviceImport(text, existing, [], nl);
    expect(plan.ok && plan.counts).toEqual({ create: 0, update: 0, unchanged: 1, error: 0 });
  });

  it("weigert bestanden zonder naamkolom, met dubbele kolommen of te veel rijen", () => {
    expect(planDeviceImport("Type\nserver", [], [], nl)).toEqual({ ok: false, error: "Het bestand mist de kolom Naam." });
    expect(planDeviceImport("Naam;name\nA;B", [], [], nl)).toEqual({ ok: false, error: "De kolom name staat er twee keer in." });
    expect(planDeviceImport("Naam", [], [], nl)).toEqual({ ok: false, error: "Het bestand bevat alleen een kopregel." });
    expect(planDeviceImport("", [], [], nl)).toEqual({ ok: false, error: "Het bestand is leeg." });
    const many = ["Naam", ...Array.from({ length: 1001 }, (_, i) => `D-${i}`)].join("\n");
    expect(planDeviceImport(many, [], [], nl)).toEqual({ ok: false, error: "Het bestand heeft meer dan 1.000 rijen. Splits het op." });
  });

  it("dubbelzinnige naam (twee apparaten die alleen in hoofdletters verschillen) is een fout", () => {
    const plan = planDeviceImport("Naam;Eigenaar\nsrv-01;Jan", [device({}), device({ id: "00000000-0000-4000-8000-000000000009", name: "Srv-01" })], [], nl);
    expect(plan.ok && plan.rows[0].action).toBe("error");
  });

  it("te lange waarden worden gemeld", () => {
    const plan = planDeviceImport(`Naam;Eigenaar\nSRV-01;${"x".repeat(121)}`, [], [], nl);
    expect(plan.ok && plan.rows[0].errors).toEqual(["Eigenaar is te lang (hoogstens 120 tekens)."]);
  });
});
