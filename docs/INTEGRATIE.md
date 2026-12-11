# Integratie: gegevens aanleveren aan NEXORA

Twee manieren, beide via HTTPS met een sleutel in de header `Authorization: Bearer <sleutel>`. Het formele contract staat in [`openapi.yaml`](openapi.yaml).

| Manier | Sleutel | Voor | Waar maken |
|---|---|---|---|
| Apparaat aansluiten | `nxe_…` (eenmalig), daarna `nxd_…` | Eén apparaat dat zelf rapporteert. Voor Windows is er de [NEXORA-agent](WINDOWS_AGENT.md); hieronder staat hoe een eigen script het doet | Integraties › Apparaat aansluiten |
| API-sleutel | `nxk_…` | Een systeem dat voor meerdere apparaten levert | Integraties › API-sleutels |

Alleen beheerders maken sleutels. In de demo-omgeving worden geen sleutels gemaakt en weigert de API gegevens (403).

## 1. Apparaat aansluiten
```bash
curl -X POST https://<jouw-nexora>/api/v1/enroll \
  -H "Content-Type: application/json" \
  -d '{"token":"nxe_…","agent_version":"0.1.0"}'
# 201 {"credential":"nxd_…","credential_id":"…","component_id":"…"}
```
Het token werkt één keer en verloopt na de gekozen tijd. Bewaar `credential` veilig op het apparaat; NEXORA kan hem niet opnieuw tonen. Opnieuw aansluiten maakt een nieuwe sleutel en trekt de oude in.

## 2. Gegevens sturen
```bash
curl -X POST https://<jouw-nexora>/api/v1/ingest \
  -H "Authorization: Bearer nxd_…" \
  -H "Content-Type: application/json" \
  -d @payload.json
```
```json
{
  "schema": "1",
  "device": { "agent_id": "…", "hostname": "SRV-APP-01", "serial": "…", "macs": ["00:11:22:33:44:55"] },
  "sent_at": "2026-01-01T12:00:00Z",
  "sequence": 1042,
  "heartbeat": { "interval_s": 60, "uptime_s": 86400 },
  "metrics": [{ "name": "cpu_percent", "value": 41.2, "unit": "%", "at": "2026-01-01T11:59:50Z" }],
  "inventory": { "os": { "name": "Windows Server", "version": "2022" }, "software": [{ "name": "Nginx", "version": "1.24", "vendor": "F5" }] }
}
```
- **`sequence`** maakt een verzoek idempotent: hetzelfde nummer met dezelfde sleutel wordt één keer verwerkt; een herhaling krijgt het eerste antwoord terug met `"duplicate": true`. Verhoog het nummer per verzoek en bewaar onverzonden verzoeken bij een verbroken verbinding.
- **`device`** is nodig bij een API-sleutel (`nxk_`). NEXORA zoekt het apparaat op `component_id`, `agent_id`, `serial`, `macs` en `hostname`, in die volgorde. Geen treffer geeft 404, meerdere treffers 409. Met een apparaatsleutel (`nxd_`) wordt `device` genegeerd.
- **`metrics`**: hoogstens 500 per verzoek. Toegestane namen: `cpu_percent`, `memory_percent`, `storage_used_percent`, `storage_total_gb`, `network_in_mbps`, `network_out_mbps`, `latency_ms`, `packet_loss_percent`, `uptime_percent`, `temperature_c`, `active_connections`. Tijdstippen mogen tot 24 uur terug en 5 minuten vooruit liggen (klokafwijking). Afgewezen metingen staan in `rejections`; de rest wordt wel opgeslagen.
- **`heartbeat.interval_s`** (10-3600) bepaalt de status: online tot 2× het interval zonder bericht, daarna onbekend, na 5× offline. Een nieuwe status geldt na twee opeenvolgende controles (elke minuut).
- **`inventory.software`** vervangt de volledige softwarelijst van het apparaat (hoogstens 5000 regels).
- **`inventory.hardware`** (optioneel) bevat `category`, `system`, `processor`, `memory`, `storage`, `volumes`, `network`, `gpu` en `warnings`; alle velden staan in `openapi.yaml`. Lege velden van het apparaat (hostname, MAC, fabrikant, model) worden aangevuld, ingevulde velden blijven staan. Onbekende categorieën geven 400.
- **`agent.version`** (optioneel) is de versie van het programma dat verstuurt; zichtbaar bij Integraties.
- Onbekende velden worden genegeerd.

### Antwoorden
| Code | Betekenis |
|---|---|
| 202 | Verwerkt: `accepted_metrics`, `rejected_metrics`, `rejections`, `matched_on`, `duplicate` |
| 400 | Ongeldige payload; `details` noemt de velden |
| 401 | Sleutel ontbreekt, is onbekend, verlopen of ingetrokken |
| 403 | Organisatie neemt geen gegevens aan (demo) |
| 404 / 409 | Apparaat niet gevonden / niet eenduidig |
| 413 | Body groter dan 1 MB of te veel metingen/softwareregels |
| 415 | Geen `Content-Type: application/json` |
| 429 | Te veel verzoeken; wacht het aantal seconden uit `Retry-After` |

Limieten: 120 verzoeken per minuut per sleutel, 3000 per minuut per organisatie, 600 per minuut per IP-adres.

## 3. Intrekken
Integraties › Intrekken. Een ingetrokken sleutel wordt bij het volgende verzoek geweigerd (401).

Een apparaat kan zichzelf ook afmelden. De sleutel is daarna direct ongeldig; de gegevens blijven in NEXORA staan.
```bash
curl -X POST https://<jouw-nexora>/api/v1/unenroll -H "Authorization: Bearer nxd_…"
# 200 {"revoked":true}
```

## 4. Collector
De collector gebruikt de apparaatsleutel (`nxd_…`) van een computer die een beheerder als collector heeft aangewezen. Deze drie adressen zijn bedoeld voor de NEXORA-agent; het contract staat in [`openapi.yaml`](openapi.yaml).

| Adres | Doet |
|---|---|
| `POST /api/v1/collector/config` | Meldt wat lokaal is toegestaan en geeft de subnetten terug, met `due` (nu scannen) en `run_for_s` (seconden tot het tijdvenster sluit, of leeg) |
| `POST /api/v1/collector/scans` | Begin, voortgang en afloop van een scan, met hoogstens 256 gevonden apparaten per bericht. `continue: false` betekent: stop direct |
| `POST /api/v1/collector/measurements` | Met `targets: true`: de apparaten die nu gemeten mogen worden. Daarnaast status, poorten, buren en metingen, met hoogstens 100 apparaten en 1000 metingen per bericht |

Alleen apparaten op de meetlijst worden aangenomen; de rest telt mee in `rejected`. Metingen mogen `latency_ms`, `packet_loss_percent`, `cpu_percent` en `temperature_c` zijn, tot 24 uur terug.

Adressen buiten het subnet worden geweigerd en geteld in `rejected`. Stuur nooit SNMP-wachtwoorden mee; onbekende velden worden weggegooid. Limieten: 240 verzoeken per minuut per sleutel, 600 per IP-adres.

Welke gegevens worden opgeslagen en waarom: zie [`PRIVACY.md`](PRIVACY.md).
