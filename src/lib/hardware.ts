export const HARDWARE_CATEGORIES = [
  { value: "laptop", label: "Laptop", componentType: "workstation" },
  { value: "desktop", label: "Desktop", componentType: "workstation" },
  { value: "server", label: "Server", componentType: "server" },
  { value: "virtual_machine", label: "Virtual Machine", componentType: "virtual_machine" },
  { value: "network_switch", label: "Netwerkswitch", componentType: "switch" },
  { value: "router", label: "Router", componentType: "router" },
  { value: "firewall", label: "Firewall", componentType: "firewall" },
  { value: "nas", label: "NAS / Storage", componentType: "storage" },
  { value: "access_point", label: "Access point", componentType: "access_point" },
  { value: "printer", label: "Printer", componentType: "other" },
  { value: "other", label: "Overige hardware", componentType: "other" },
] as const;

export type HardwareCategory = (typeof HARDWARE_CATEGORIES)[number]["value"];
type JsonRecord = Record<string, unknown>;

export type HardwareInventoryPayload = {
  agentId: string;
  agentVersion: string;
  category: HardwareCategory;
  system: {
    hostname: string;
    manufacturer: string | null;
    model: string | null;
    serialNumber: string | null;
    uuid: string | null;
    biosVersion: string | null;
    biosManufacturer: string | null;
    baseboardManufacturer: string | null;
    baseboardModel: string | null;
    operatingSystem: string | null;
    osVersion: string | null;
    osBuild: string | null;
    installDate: string | null;
    architecture: string | null;
  };
  processor: {
    manufacturer: string | null;
    model: string | null;
    physicalCores: number | null;
    logicalProcessors: number | null;
    maxClockMhz: number | null;
    architecture: string | null;
  };
  memory: {
    totalBytes: number | null;
    availableBytes: number | null;
    type: string | null;
    speedMhz: number | null;
    slotsUsed: number | null;
    slotsTotal: number | null;
  };
  storage: {
    manufacturer: string | null;
    model: string | null;
    mediaType: string | null;
    sizeBytes: number | null;
  }[];
  volumes: {
    driveLetter: string | null;
    label: string | null;
    fileSystem: string | null;
    totalBytes: number | null;
    freeBytes: number | null;
  }[];
  network: {
    name: string | null;
    description: string | null;
    adapterType: string | null;
    macAddress: string | null;
    ipAddresses: string[];
    connected: boolean | null;
    speedBps: number | null;
  }[];
  gpu: {
    name: string | null;
    manufacturer: string | null;
    videoMemoryBytes: number | null;
    driverVersion: string | null;
  }[];
  software: {
    name: string;
    publisher: string | null;
    version: string | null;
    installDate: string | null;
    installLocation: string | null;
    category: string | null;
  }[];
  warnings: string[];
};

function record(value: unknown, label: string): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} bevat geen geldig object.`);
  }
  return value as JsonRecord;
}

function text(value: unknown, label: string, maxLength: number, required = false): string | null {
  if (value === null || value === undefined || value === "") {
    if (required) throw new Error(`${label} ontbreekt.`);
    return null;
  }
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new Error(`${label} is ongeldig of te lang.`);
  }
  const cleaned = value.trim();
  if (required && !cleaned) throw new Error(`${label} ontbreekt.`);
  return cleaned || null;
}

function number(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1e15) {
    throw new Error(`${label} bevat geen geldig getal.`);
  }
  return value;
}

function list<T>(value: unknown, label: string, maxLength: number, parse: (item: unknown, index: number) => T): T[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxLength) throw new Error(`${label} bevat te veel of ongeldige gegevens.`);
  return value.map(parse);
}

function stringList(value: unknown, label: string, maxLength: number): string[] {
  return list(value, label, maxLength, (item, index) => {
    const result = text(item, `${label} ${index + 1}`, 200, true);
    return result!;
  });
}

export function parseHardwareInventory(value: unknown): HardwareInventoryPayload {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== "string" || serialized.length > 750_000) {
    throw new Error("De inventaris is groter dan toegestaan.");
  }
  const input = record(value, "De inventaris");
  const agentId = text(input.agentId, "Agent-ID", 36, true)!;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(agentId)) {
    throw new Error("De agent-ID is ongeldig.");
  }
  const category = text(input.category, "Hardwarecategorie", 40, true);
  if (!HARDWARE_CATEGORIES.some((item) => item.value === category)) {
    throw new Error("De hardwarecategorie is ongeldig.");
  }
  const agentVersion = text(input.agentVersion, "Agentversie", 40, true)!;
  const system = record(input.system, "Systeemgegevens");
  const processor = record(input.processor, "Processorinformatie");
  const memory = record(input.memory, "Geheugeninformatie");

  return {
    agentId,
    agentVersion,
    category: category as HardwareCategory,
    system: {
      hostname: text(system.hostname, "Computernaam", 120, true)!,
      manufacturer: text(system.manufacturer, "Fabrikant", 200),
      model: text(system.model, "Model", 200),
      serialNumber: text(system.serialNumber, "Serienummer", 200),
      uuid: text(system.uuid, "Systeem-UUID", 100),
      biosVersion: text(system.biosVersion, "BIOS-versie", 200),
      biosManufacturer: text(system.biosManufacturer, "BIOS-fabrikant", 200),
      baseboardManufacturer: text(system.baseboardManufacturer, "Moederbordfabrikant", 200),
      baseboardModel: text(system.baseboardModel, "Moederbordmodel", 200),
      operatingSystem: text(system.operatingSystem, "Besturingssysteem", 200),
      osVersion: text(system.osVersion, "OS-versie", 100),
      osBuild: text(system.osBuild, "OS-build", 100),
      installDate: text(system.installDate, "Installatiedatum", 40),
      architecture: text(system.architecture, "Systeemarchitectuur", 80),
    },
    processor: {
      manufacturer: text(processor.manufacturer, "CPU-fabrikant", 200),
      model: text(processor.model, "CPU-model", 300),
      physicalCores: number(processor.physicalCores, "Fysieke cores"),
      logicalProcessors: number(processor.logicalProcessors, "Logische processors"),
      maxClockMhz: number(processor.maxClockMhz, "Maximale CPU-kloksnelheid"),
      architecture: text(processor.architecture, "CPU-architectuur", 80),
    },
    memory: {
      totalBytes: number(memory.totalBytes, "Totaal geheugen"),
      availableBytes: number(memory.availableBytes, "Beschikbaar geheugen"),
      type: text(memory.type, "Geheugentype", 100),
      speedMhz: number(memory.speedMhz, "Geheugensnelheid"),
      slotsUsed: number(memory.slotsUsed, "Gebruikte geheugenslots"),
      slotsTotal: number(memory.slotsTotal, "Totaal geheugenslots"),
    },
    storage: list(input.storage, "Schijven", 128, (item, index) => {
      const disk = record(item, `Schijf ${index + 1}`);
      return {
        manufacturer: text(disk.manufacturer, "Schijffabrikant", 200),
        model: text(disk.model, "Schijfmodel", 300),
        mediaType: text(disk.mediaType, "Schijftype", 80),
        sizeBytes: number(disk.sizeBytes, "Schijfcapaciteit"),
      };
    }),
    volumes: list(input.volumes, "Volumes", 256, (item, index) => {
      const volume = record(item, `Volume ${index + 1}`);
      return {
        driveLetter: text(volume.driveLetter, "Stationsletter", 20),
        label: text(volume.label, "Volumenaam", 200),
        fileSystem: text(volume.fileSystem, "Bestandssysteem", 80),
        totalBytes: number(volume.totalBytes, "Volumecapaciteit"),
        freeBytes: number(volume.freeBytes, "Vrije ruimte"),
      };
    }),
    network: list(input.network, "Netwerkadapters", 64, (item, index) => {
      const adapter = record(item, `Netwerkadapter ${index + 1}`);
      if (adapter.connected !== null && adapter.connected !== undefined && typeof adapter.connected !== "boolean") {
        throw new Error("De verbindingsstatus van een netwerkadapter is ongeldig.");
      }
      return {
        name: text(adapter.name, "Adapternaam", 200),
        description: text(adapter.description, "Adapterbeschrijving", 300),
        adapterType: text(adapter.adapterType, "Adaptertype", 100),
        macAddress: text(adapter.macAddress, "MAC-adres", 40),
        ipAddresses: stringList(adapter.ipAddresses, "IP-adressen", 32),
        connected: typeof adapter.connected === "boolean" ? adapter.connected : null,
        speedBps: number(adapter.speedBps, "Netwerksnelheid"),
      };
    }),
    gpu: list(input.gpu, "Grafische adapters", 32, (item, index) => {
      const adapter = record(item, `Grafische adapter ${index + 1}`);
      return {
        name: text(adapter.name, "GPU-model", 300),
        manufacturer: text(adapter.manufacturer, "GPU-fabrikant", 200),
        videoMemoryBytes: number(adapter.videoMemoryBytes, "Videogeheugen"),
        driverVersion: text(adapter.driverVersion, "GPU-driver", 120),
      };
    }),
    software: list(input.software, "Geïnstalleerde software", 2000, (item, index) => {
      const program = record(item, `Software ${index + 1}`);
      return {
        name: text(program.name, "Softwarenaam", 300, true)!,
        publisher: text(program.publisher, "Softwarefabrikant", 300),
        version: text(program.version, "Softwareversie", 120),
        installDate: text(program.installDate, "Software-installatiedatum", 40),
        installLocation: text(program.installLocation, "Softwarelocatie", 1000),
        category: text(program.category, "Softwarecategorie", 120),
      };
    }),
    warnings: stringList(input.warnings, "Inventariswaarschuwingen", 100),
  };
}
