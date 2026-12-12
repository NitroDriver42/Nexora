import { describe, expect, it } from "vitest";
import { agentAtLeast, allowedLocally, collectorMeasureSchema, collectorReportSchema, contactLost, hostCount, intervalText, parseFilter, parseSubnet, scopeSchema, speedText, suggestName, trafficText } from "@/lib/discovery";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

describe("parseSubnet", () => {
  it.each([["192.168.1.17/24", "192.168.1.0/24"], [" 10.7.15.200/20 ", "10.7.0.0/20"], ["172.31.255.255/32", "172.31.255.255/32"], ["172.16.0.0/24", "172.16.0.0/24"]])(
    "normaliseert %s", (input, cidr) => expect(parseSubnet(input)).toEqual({ cidr }));
  it.each(["8.8.8.0/24", "172.15.0.0/24", "172.32.0.0/24", "192.169.0.0/24", "0.0.0.0/0", "10.0.0.0/8", "10.0.0.0/19", "fd00::/120", "10.0.0/24", "10.0.0.256/24", "10.0.0.0", "10.0.0.0/33", "127.0.0.1/32"])(
    "weigert %s", (input) => expect(parseSubnet(input)).toHaveProperty("error"));
});

it("telt de adressen van een scan", () => {
  expect([hostCount("10.0.0.0/24"), hostCount("10.0.0.0/20"), hostCount("10.0.0.0/31"), hostCount("10.0.0.1/32")]).toEqual([254, 4094, 2, 1]);
});

it("vergelijkt met de lokale lijst van de collector", () => {
  expect(allowedLocally("10.7.0.0/24", null)).toBeNull();
  expect(allowedLocally("10.7.0.0/24", [])).toBe(false);
  expect(allowedLocally("10.7.0.0/24", ["10.7.0.0/20"])).toBe(true);
  expect(allowedLocally("10.7.0.0/20", ["10.7.0.0/24"])).toBe(false);
  expect(allowedLocally("10.8.0.0/24", ["10.7.0.0/24", "10.8.0.0/24"])).toBe(true);
});

describe("scopeSchema", () => {
  const valid = { name: "Kantoor", interval_minutes: "1440", rate_per_second: "20", window_start: null, window_end: null, use_snmp: true };
  it("accepteert een gewoon subnet en een nachtvenster", () => {
    expect(scopeSchema.safeParse(valid).success).toBe(true);
    expect(scopeSchema.safeParse({ ...valid, window_start: "22:00", window_end: "06:00" }).success).toBe(true);
  });
  it.each([{ name: " " }, { interval_minutes: "7" }, { rate_per_second: "101" }, { rate_per_second: "0" }, { window_start: "22:00" }, { window_start: "22:00", window_end: "22:00" }, { window_start: "25:00", window_end: "06:00" }])(
    "weigert %o", (change) => expect(scopeSchema.safeParse({ ...valid, ...change }).success).toBe(false));
});

describe("collectorReportSchema", () => {
  const valid = { scan_id: "f7b00000-0000-4000-8000-0000000005c1", scope_id: "F7B00000-0000-4000-8000-0000000005c2", state: "running", hosts_probed: 10,
    hosts: [{ ip: "10.7.0.1", mac: "3c-52-82-00-00-01", methods: ["ping", "snmp"], category: "network_switch", community: "geheim" }] };
  it("laat onbekende velden weg en maakt ids klein", () => {
    const parsed = collectorReportSchema.parse(valid);
    expect(parsed.scope_id).toBe("f7b00000-0000-4000-8000-0000000005c2");
    expect(parsed.hosts?.[0]).not.toHaveProperty("community");
  });
  it.each([{ state: "klaar" }, { scan_id: "x" }, { hosts: [{ ip: "fd00::1" }] }, { hosts: [{ ip: "10.0.0.1", mac: "zz" }] }, { hosts: [{ ip: "10.0.0.1", methods: ["nmap"] }] },
    { hosts: Array.from({ length: 257 }, () => ({ ip: "10.0.0.1" })) }])("weigert %#", (change) => expect(collectorReportSchema.safeParse({ ...valid, ...change }).success).toBe(false));
});

it("stelt een naam voor zonder iets te verzinnen", () => {
  const none = { sys_name: null, hostname: null, vendor: null, model: null, ip: "10.7.0.1" };
  expect(suggestName({ ...none, sys_name: "sw-01.lan", hostname: "anders" })).toBe("sw-01");
  expect(suggestName({ ...none, vendor: "Cisco", model: "C9200" })).toBe("Cisco C9200 (10.7.0.1)");
  expect(suggestName(none)).toBe("10.7.0.1");
});

it("ziet een stille collector na vijf minuten", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  expect(contactLost("2026-12-10T11:56:00Z", now)).toBe(false);
  expect(contactLost("2026-12-10T11:54:00Z", now)).toBe(true);
});

it("kent vaste filters en intervallen", () => {
  expect(parseFilter("genegeerd")).toBe("genegeerd");
  expect(parseFilter("onzin")).toBe("nieuw");
  expect(intervalText(1440, nl)).toBe("Elke dag");
  expect(intervalText(45, nl)).toBe("Elke 45 minuten");
});

describe("collectorMeasureSchema", () => {
  const id = "F7C00000-0000-4000-8000-0000000000C1";
  it("neemt een gewoon bericht aan", () => {
    expect(collectorMeasureSchema.safeParse({ targets: true }).success).toBe(true);
    const parsed = collectorMeasureSchema.parse({
      devices: [{ id, reachable: true, uptime_s: 5, ports: [{ name: "Gi1", status: "up" }], neighbours: [{ port: "Gi1", protocol: "lldp", mac: "02:7c:00:00:00:01" }], snmp_community: "geheim" }],
      metrics: [{ id, name: "latency_ms", value: 0.4, at: "2026-12-11T12:00:00.123Z" }],
    });
    expect(parsed.devices![0].id).toBe(id.toLowerCase());
    expect(JSON.stringify(parsed)).not.toContain("geheim");
  });
  it.each([
    { devices: [{ id, reachable: "ja" }] }, { devices: [{ id, reachable: true, ports: [{ name: "Gi1", status: "kapot" }] }] }, { devices: [{ id, reachable: true, ports: [{ name: "Gi1", status: "up", in_mbps: -1 }] }] },
    { metrics: [{ id, name: "wachtwoord", value: 1, at: "2026-12-11T12:00:00Z" }] }, { metrics: [{ id, name: "latency_ms", value: 1, at: "gisteren" }] },
    { devices: Array.from({ length: 101 }, () => ({ id, reachable: true })) },
  ])("weigert %#", (value) => expect(collectorMeasureSchema.safeParse(value).success).toBe(false));
});

it("toont verkeer en snelheid pas als ze bekend zijn", () => {
  expect([trafficText(null, 1, nl), trafficText(0.126, 1234.5, nl)]).toEqual([null, "0,13 in, 1.235 uit"]);
  expect([speedText(null, nl), speedText(0, nl), speedText(100, nl), speedText(2500, nl)]).toEqual([null, null, "100 Mbps", "2,5 Gbps"]);
});

it("vergelijkt agentversies", () => {
  expect([agentAtLeast("1.2.0", "1.2.0"), agentAtLeast("1.10.0", "1.2.0"), agentAtLeast("2.0", "1.2.0"), agentAtLeast("1.1.9", "1.2.0"), agentAtLeast(null, "1.2.0")]).toEqual([true, true, true, false, false]);
});
