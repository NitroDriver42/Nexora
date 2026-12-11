import { describe, expect, it } from "vitest";
import { MAX_METRICS, bearerToken, describeIssues, enrollSchema, ingestSchema, toHttp } from "@/lib/ingest";
import { readJsonBody } from "@/lib/api-body";

const valid = {
  schema: "1",
  device: { hostname: "SRV-APP-01", macs: ["00:11:22:33:44:55"] },
  sent_at: "2026-01-01T12:00:00Z",
  sequence: 1042,
  heartbeat: { interval_s: 60, uptime_s: 86400 },
  metrics: [{ name: "cpu_percent", value: 41.2, unit: "%", at: "2026-01-01T11:59:50Z" }],
  inventory: { os: { name: "Windows Server", version: "2022" }, software: [{ name: "Nginx", version: "1.24", vendor: "F5" }] },
};

describe("ingest-contract", () => {
  it("accepteert het voorbeeld uit de documentatie", () => {
    expect(ingestSchema.safeParse(valid).success).toBe(true);
  });

  it("laat onbekende velden weg in plaats van ze door te geven", () => {
    const parsed = ingestSchema.parse({ ...valid, extra: "x", device: { ...valid.device, wachtwoord: "geheim" } });
    expect(parsed).not.toHaveProperty("extra");
    expect(parsed.device).not.toHaveProperty("wachtwoord");
  });

  it.each([
    ["ander schema", { ...valid, schema: "2" }],
    ["negatief volgnummer", { ...valid, sequence: -1 }],
    ["volgnummer als tekst", { ...valid, sequence: "1" }],
    ["interval te kort", { ...valid, heartbeat: { interval_s: 5 } }],
    ["meting zonder getal", { ...valid, metrics: [{ name: "cpu_percent", value: "hoog" }] }],
    ["tijd zonder zone", { ...valid, metrics: [{ name: "cpu_percent", value: 1, at: "2026-01-01 12:00" }] }],
    ["onbekende hardwarecategorie", { ...valid, inventory: { hardware: { category: "raket" } } }],
    ["te veel schijven", { ...valid, inventory: { hardware: { storage: Array.from({ length: 129 }, () => ({})) } } }],
    ["negatieve capaciteit", { ...valid, inventory: { hardware: { memory: { totalBytes: -1 } } } }],
    ["ongeldig MAC-adres", { ...valid, device: { macs: ["zz:11"] } }],
    ["te veel metingen", { ...valid, metrics: Array.from({ length: MAX_METRICS + 1 }, () => ({ name: "cpu_percent", value: 1 })) }],
  ])("weigert %s", (_, payload) => {
    expect(ingestSchema.safeParse(payload).success).toBe(false);
  });

  it("neemt hardware over, met lege velden, en laat niet-gevraagde velden vallen", () => {
    const parsed = ingestSchema.parse({ ...valid, agent: { version: "1.0.0" }, inventory: { hardware: {
      category: "laptop", system: { hostname: "LT-01", serialNumber: null, loggedOnUser: "j.jansen" },
      network: [{ macAddress: "00:11:22:33:44:55", ipAddresses: ["10.0.0.4"], connected: null }], browserHistory: [],
    } } });
    expect(parsed.agent?.version).toBe("1.0.0");
    expect(parsed.inventory?.hardware?.system).toEqual({ hostname: "LT-01", serialNumber: null });
    expect(parsed.inventory?.hardware).not.toHaveProperty("browserHistory");
  });

  it("beschrijft fouten met pad, zonder de ingestuurde waarde", () => {
    const result = ingestSchema.safeParse({ ...valid, sequence: "geheim-123" });
    expect(result.success).toBe(false);
    const text = describeIssues(result.error!).join(" ");
    expect(text).toContain("sequence");
    expect(text).not.toContain("geheim-123");
  });

  it("vraagt een token bij aansluiten", () => {
    expect(enrollSchema.safeParse({}).success).toBe(false);
    expect(enrollSchema.safeParse({ token: "nxe_abc", agent_version: "0.1.0" }).success).toBe(true);
  });
});

describe("bearerToken", () => {
  it("leest een Bearer-header", () => expect(bearerToken("Bearer nxk_abc123")).toBe("nxk_abc123"));
  it.each([null, "", "nxk_abc", "Basic abc", "Bearer ", "Bearer a b", "Bearer <script>"])("weigert %s", (header) => expect(bearerToken(header)).toBeNull());
});

describe("toHttp", () => {
  it("neemt de status over en zet Retry-After bij 429", () => {
    const r = toHttp({ status: 429, error: "Te veel", retry_after: 12.2 });
    expect(r.status).toBe(429);
    expect(r.headers["Retry-After"]).toBe("13");
    expect(r.body).toEqual({ error: "Te veel" });
  });
  it("geeft 202 zonder interne velden", () => {
    const r = toHttp({ status: 202, accepted_metrics: 2 });
    expect(r).toMatchObject({ status: 202, body: { accepted_metrics: 2 } });
    expect(r.body).not.toHaveProperty("status");
  });
  it.each([null, [], "x", { status: 302 }, { status: "202" }])("maakt van %j een 500 zonder details", (value) => {
    const r = toHttp(value);
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ error: "Onverwacht antwoord." });
  });
});

describe("readJsonBody", () => {
  const req = (body: string, type = "application/json", length?: string) =>
    new Request("http://x/api", { method: "POST", body, headers: { "content-type": type, ...(length ? { "content-length": length } : {}) } });

  it("leest geldige JSON", async () => expect(await readJsonBody(req('{"a":1}'), 100)).toEqual({ ok: true, value: { a: 1 } }));
  it("weigert ander content-type", async () => expect(await readJsonBody(req("{}", "text/plain"), 100)).toMatchObject({ ok: false, status: 415 }));
  it("weigert te grote body, ook zonder juiste Content-Length", async () => {
    expect(await readJsonBody(req("x".repeat(200)), 100)).toMatchObject({ ok: false, status: 413 });
  });
  it("weigert ongeldige JSON", async () => expect(await readJsonBody(req("{kapot"), 100)).toMatchObject({ ok: false, status: 400 }));
  it("haalt NUL-tekens uit tekst, want Postgres kan die niet opslaan", async () => expect(await readJsonBody(req('{"a":["x\\u0000y"]}'), 100)).toEqual({ ok: true, value: { a: ["xy"] } }));
});
