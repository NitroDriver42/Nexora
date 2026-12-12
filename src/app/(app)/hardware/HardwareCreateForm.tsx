"use client";

import { useState } from "react";
import { HARDWARE_CATEGORIES, type HardwareCategory } from "@/lib/hardware";

type Props = {
  action: (formData: FormData) => Promise<void>;
  initialCategory?: HardwareCategory;
};

const NETWORK_CATEGORIES: HardwareCategory[] = ["network_switch", "router", "firewall", "nas", "access_point", "printer"];
const COMPUTE_CATEGORIES: HardwareCategory[] = ["laptop", "desktop", "server", "virtual_machine"];

export default function HardwareCreateForm({ action, initialCategory = "laptop" }: Props) {
  const [category, setCategory] = useState<HardwareCategory>(initialCategory);
  const isNetwork = NETWORK_CATEGORIES.includes(category);
  const isCompute = COMPUTE_CATEGORIES.includes(category);

  return (
    <section className="card">
      <p className="section-kicker">Handmatige registratie</p>
      <h2>Hardware toevoegen</h2>
      <form action={action} className="mt-3 grid max-w-3xl gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Hardwarecategorie
          <select name="category" className="input mt-1" value={category} onChange={(event) => setCategory(event.target.value as HardwareCategory)}>
            {HARDWARE_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-sm sm:col-span-2">Naam *
          <input name="name" className="input mt-1" required maxLength={120} placeholder="Bijvoorbeeld LAPTOP-01" />
        </label>
        <label className="text-sm">Computernaam / hostname
          <input name="hostname" className="input mt-1" maxLength={120} />
        </label>
        <label className="text-sm">Fabrikant
          <input name="manufacturer" className="input mt-1" maxLength={200} />
        </label>
        <label className="text-sm">Model
          <input name="model" className="input mt-1" maxLength={200} />
        </label>
        <label className="text-sm">Serienummer
          <input name="serialNumber" className="input mt-1" maxLength={200} />
        </label>
        {(category === "laptop" || category === "desktop" || category === "server" || category === "virtual_machine") && (
          <>
            <label className="text-sm">Systeem-UUID
              <input name="uuid" className="input mt-1" maxLength={100} />
            </label>
            <label className="text-sm">Besturingssysteem
              <input name="operatingSystem" className="input mt-1" maxLength={200} />
            </label>
            <label className="text-sm">OS-versie
              <input name="osVersion" className="input mt-1" maxLength={100} />
            </label>
            <label className="text-sm">BIOS-versie
              <input name="biosVersion" className="input mt-1" maxLength={200} />
            </label>
          </>
        )}
        {isCompute && (
          <>
            <label className="text-sm">Processormodel
              <input name="processorModel" className="input mt-1" maxLength={300} />
            </label>
            <label className="text-sm">Aantal CPU-cores
              <input name="processorCores" type="number" min={0} max={4096} step={1} className="input mt-1" />
            </label>
            <label className="text-sm">Geheugen (GB)
              <input name="memoryGb" type="number" min={0} max={2048} step="any" className="input mt-1" />
            </label>
            <label className="text-sm">Opslagcapaciteit (GB)
              <input name="storageGb" type="number" min={0} max={100000} step="any" className="input mt-1" />
            </label>
          </>
        )}
        {isNetwork && (
          <>
            <label className="text-sm">Beheer-IP-adres
              <input name="managementIpAddress" className="input mt-1" maxLength={45} placeholder="192.168.1.1" />
            </label>
            <label className="text-sm">MAC-adres
              <input name="macAddress" className="input mt-1" maxLength={40} placeholder="00:11:22:33:44:55" />
            </label>
            <label className="text-sm">Firmwareversie
              <input name="firmwareVersion" className="input mt-1" maxLength={200} />
            </label>
          </>
        )}
        <label className="text-sm sm:col-span-2">Notities
          <textarea name="notes" className="input mt-1 min-h-20" maxLength={2000} />
        </label>
        <button className="btn-primary justify-self-start">Hardware opslaan</button>
      </form>
    </section>
  );
}
