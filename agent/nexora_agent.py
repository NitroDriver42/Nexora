#!/usr/bin/env python3
"""Read-only, loopback-only Windows inventory bridge for NEXORA."""

from __future__ import annotations

import argparse
import base64
import json
import os
import platform
import subprocess
import sys
import time
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse

AGENT_VERSION = "1.0.0"
PORT = 43127
MAX_RESPONSE_BYTES = 750_000
SCAN_COOLDOWN_SECONDS = 5

POWERSHELL_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$warnings = [System.Collections.Generic.List[string]]::new()
function Read-Cim([string]$Class, [string]$Label, [string]$Filter = $null) {
  try {
    if ($Filter) { return @(Get-CimInstance -ClassName $Class -Filter $Filter -ErrorAction Stop) }
    return @(Get-CimInstance -ClassName $Class -ErrorAction Stop)
  } catch {
    [void]$warnings.Add("$Label kon niet worden uitgelezen.")
    return @()
  }
}
function First-Value($Object, [string]$Property) {
  if ($null -eq $Object) { return $null }
  $value = $Object.$Property
  if ($null -eq $value -or [string]::IsNullOrWhiteSpace([string]$value)) { return $null }
  return [string]$value
}
function Number-Value($Value) {
  if ($null -eq $Value) { return $null }
  try { return [double]$Value } catch { return $null }
}

$computer = (Read-Cim 'Win32_ComputerSystem' 'Computergegevens' | Select-Object -First 1)
$bios = (Read-Cim 'Win32_BIOS' 'BIOS-gegevens' | Select-Object -First 1)
$product = (Read-Cim 'Win32_ComputerSystemProduct' 'Systeemidentificatie' | Select-Object -First 1)
$board = (Read-Cim 'Win32_BaseBoard' 'Moederbordgegevens' | Select-Object -First 1)
$os = (Read-Cim 'Win32_OperatingSystem' 'Besturingssysteem' | Select-Object -First 1)
$processors = @(Read-Cim 'Win32_Processor' 'Processorgegevens')
$memoryModules = @(Read-Cim 'Win32_PhysicalMemory' 'Geheugenmodules')
$memoryArrays = @(Read-Cim 'Win32_PhysicalMemoryArray' 'Geheugenslots')
$disks = @(Read-Cim 'Win32_DiskDrive' 'Fysieke schijven')
$volumes = @(Read-Cim 'Win32_LogicalDisk' 'Volumes' 'DriveType = 3')
$adapters = @(Read-Cim 'Win32_NetworkAdapterConfiguration' 'Netwerkadapters' 'IPEnabled = True')
$gpus = @(Read-Cim 'Win32_VideoController' 'Grafische adapters')
$enclosure = (Read-Cim 'Win32_SystemEnclosure' 'Behuizing' | Select-Object -First 1)
$physicalDiskInfo = @()
try { $physicalDiskInfo = @(Get-PhysicalDisk -ErrorAction Stop) } catch {
  [void]$warnings.Add('Het fysieke mediumtype van sommige schijven kon niet worden vastgesteld.')
}

$totalMemory = if ($computer) { Number-Value $computer.TotalPhysicalMemory } else { $null }
$availableMemory = if ($os) { Number-Value $os.FreePhysicalMemory } else { $null }
if ($null -ne $availableMemory) { $availableMemory = $availableMemory * 1024 }
$memoryTypeNames = @{ 20='DDR'; 21='DDR2'; 24='DDR3'; 26='DDR4'; 34='DDR5' }
$memoryType = ($memoryModules | ForEach-Object { $memoryTypeNames[[int]$_.SMBIOSMemoryType] } | Where-Object { $_ } | Select-Object -Unique) -join ', '
$memorySpeed = ($memoryModules | Where-Object { $_.Speed } | Measure-Object -Property Speed -Maximum).Maximum
$chassisTypes = @()
if ($enclosure -and $enclosure.ChassisTypes) { $chassisTypes = @($enclosure.ChassisTypes | ForEach-Object { [int]$_ }) }
$category = if ($chassisTypes | Where-Object { $_ -in @(8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32) }) { 'laptop' } else { 'desktop' }
$architecture = if ($os) { [string]$os.OSArchitecture } else { $null }

$storage = foreach ($disk in $disks) {
  $physical = $physicalDiskInfo | Where-Object { [string]$_.DeviceId -eq [string]$disk.Index } | Select-Object -First 1
  $media = if ($physical -and [string]$physical.BusType -eq 'NVMe') { 'NVMe' }
    elseif ($physical -and [string]$physical.MediaType -eq 'SSD') { 'SSD' }
    elseif ($physical -and [string]$physical.MediaType -eq 'HDD') { 'HDD' }
    elseif ($disk.MediaType -match 'SSD') { 'SSD' }
    elseif ($disk.MediaType -match 'Fixed hard disk') { 'HDD (type niet bevestigd)' }
    else { First-Value $disk 'MediaType' }
  [ordered]@{
    manufacturer = First-Value $disk 'Manufacturer'
    model = First-Value $disk 'Model'
    mediaType = $media
    sizeBytes = Number-Value $disk.Size
  }
}
$volumeData = foreach ($volume in $volumes) {
  [ordered]@{
    driveLetter = First-Value $volume 'DeviceID'
    label = First-Value $volume 'VolumeName'
    fileSystem = First-Value $volume 'FileSystem'
    totalBytes = Number-Value $volume.Size
    freeBytes = Number-Value $volume.FreeSpace
  }
}
$networkData = foreach ($adapter in $adapters) {
  $configuration = Get-CimInstance Win32_NetworkAdapter -Filter "DeviceID = '$($adapter.Index)'" -ErrorAction SilentlyContinue
  [ordered]@{
    name = if ($configuration) { First-Value $configuration 'NetConnectionID' } else { $null }
    description = First-Value $adapter 'Description'
    adapterType = if ($configuration) { First-Value $configuration 'AdapterType' } else { $null }
    macAddress = First-Value $adapter 'MACAddress'
    ipAddresses = @($adapter.IPAddress | Where-Object { $_ })
    connected = if ($configuration) { [bool]$configuration.NetEnabled } else { $null }
    speedBps = if ($configuration) { Number-Value $configuration.Speed } else { $null }
  }
}
$gpuData = foreach ($gpu in $gpus) {
  [ordered]@{
    name = First-Value $gpu 'Name'
    manufacturer = First-Value $gpu 'AdapterCompatibility'
    videoMemoryBytes = Number-Value $gpu.AdapterRAM
    driverVersion = First-Value $gpu 'DriverVersion'
  }
}
$softwareEntries = [System.Collections.Generic.List[object]]::new()
$registryPaths = @(
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
foreach ($registryPath in $registryPaths) {
  try {
    foreach ($program in (Get-ItemProperty $registryPath -ErrorAction Stop)) {
      $displayName = First-Value $program 'DisplayName'
      if (-not $displayName -or $program.SystemComponent -eq 1) { continue }
      [void]$softwareEntries.Add([ordered]@{
        name = $displayName
        publisher = First-Value $program 'Publisher'
        version = First-Value $program 'DisplayVersion'
        installDate = First-Value $program 'InstallDate'
        installLocation = First-Value $program 'InstallLocation'
        category = $null
      })
    }
  } catch {
    [void]$warnings.Add('Een software-registerlocatie kon niet worden uitgelezen.')
  }
}
$software = @($softwareEntries | Sort-Object name, version -Unique | Select-Object -First 2000)
$processorData = [ordered]@{
  manufacturer = ($processors | ForEach-Object { First-Value $_ 'Manufacturer' } | Where-Object { $_ } | Select-Object -Unique) -join ', '
  model = ($processors | ForEach-Object { First-Value $_ 'Name' } | Where-Object { $_ } | Select-Object -Unique) -join ', '
  physicalCores = if ($processors.Count) { [double](($processors | Measure-Object -Property NumberOfCores -Sum).Sum) } else { $null }
  logicalProcessors = if ($processors.Count) { [double](($processors | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum) } else { $null }
  maxClockMhz = if ($processors.Count) { [double](($processors | Measure-Object -Property MaxClockSpeed -Maximum).Maximum) } else { $null }
  architecture = if ($processors.Count) {
    switch ([int]$processors[0].Architecture) { 0 { 'x86' } 5 { 'ARM' } 9 { 'x64' } 12 { 'ARM64' } default { [string]$processors[0].Architecture } }
  } else { $null }
}
$memoryData = [ordered]@{
  totalBytes = $totalMemory
  availableBytes = $availableMemory
  type = if ($memoryType) { $memoryType } else { $null }
  speedMhz = if ($memorySpeed) { [double]$memorySpeed } else { $null }
  slotsUsed = if ($memoryModules.Count) { [double]$memoryModules.Count } else { $null }
  slotsTotal = if ($memoryArrays.Count) { [double](($memoryArrays | Measure-Object -Property MemoryDevices -Sum).Sum) } else { $null }
}
$inventory = [ordered]@{
  agentId = $env:NEXORA_AGENT_ID
  category = $category
  system = [ordered]@{
    hostname = First-Value $computer 'Name'
    manufacturer = First-Value $computer 'Manufacturer'
    model = First-Value $computer 'Model'
    serialNumber = First-Value $bios 'SerialNumber'
    uuid = First-Value $product 'UUID'
    biosVersion = First-Value $bios 'SMBIOSBIOSVersion'
    biosManufacturer = First-Value $bios 'Manufacturer'
    baseboardManufacturer = First-Value $board 'Manufacturer'
    baseboardModel = First-Value $board 'Product'
    operatingSystem = First-Value $os 'Caption'
    osVersion = First-Value $os 'Version'
    osBuild = First-Value $os 'BuildNumber'
    installDate = if ($os -and $os.InstallDate) { $os.InstallDate.ToString('o') } else { $null }
    architecture = $architecture
  }
  processor = $processorData
  memory = $memoryData
  storage = @($storage)
  volumes = @($volumeData)
  network = @($networkData)
  gpu = @($gpuData)
  software = $software
  warnings = @($warnings)
}
$inventory | ConvertTo-Json -Depth 8 -Compress
"""


def _agent_id_path() -> Path:
    root = os.environ.get("LOCALAPPDATA")
    base = Path(root) if root else Path.home() / ".local" / "share"
    return base / "NEXORA" / "agent-id"


def get_agent_id(path: Path | None = None) -> str:
    agent_path = path or _agent_id_path()
    agent_path.parent.mkdir(parents=True, exist_ok=True)
    if agent_path.exists():
        value = agent_path.read_text(encoding="ascii").strip()
        return str(uuid.UUID(value))
    value = str(uuid.uuid4())
    temporary = agent_path.with_suffix(".tmp")
    temporary.write_text(value, encoding="ascii")
    temporary.replace(agent_path)
    return value


def collect_inventory(agent_id: str) -> dict:
    if platform.system() != "Windows":
        raise RuntimeError("De NEXORA-agent ondersteunt in deze versie alleen Windows.")
    encoded_script = base64.b64encode(POWERSHELL_SCRIPT.encode("utf-16le")).decode("ascii")
    env = os.environ.copy()
    env["NEXORA_AGENT_ID"] = agent_id
    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded_script],
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=90,
            env=env,
            creationflags=creation_flags,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise RuntimeError(f"PowerShell kon de inventarisatie niet uitvoeren: {error}") from error
    if result.returncode != 0:
        message = result.stderr.strip()[:500] or "Onbekende PowerShell-fout."
        raise RuntimeError(f"Inventarisatie mislukt: {message}")
    try:
        inventory = json.loads(result.stdout)
    except json.JSONDecodeError as error:
        raise RuntimeError("De Windows-inventarisatie leverde geen geldige JSON op.") from error
    if not isinstance(inventory, dict) or not isinstance(inventory.get("system"), dict):
        raise RuntimeError("De Windows-inventarisatie mist systeemgegevens.")
    inventory["agentId"] = agent_id
    inventory["agentVersion"] = AGENT_VERSION
    encoded = json.dumps(inventory, ensure_ascii=False).encode("utf-8")
    if len(encoded) > MAX_RESPONSE_BYTES:
        raise RuntimeError("De verzamelde inventaris is groter dan de maximale berichtgrootte.")
    return inventory


class AgentServer(HTTPServer):
    def __init__(self, server_address: tuple[str, int], allowed_origin: str, agent_id: str):
        super().__init__(server_address, AgentHandler)
        self.allowed_origin = allowed_origin
        self.agent_id = agent_id
        self.last_scan = 0.0


class AgentHandler(BaseHTTPRequestHandler):
    server: AgentServer

    def _origin_is_allowed(self) -> bool:
        return self.headers.get("Origin") == self.server.allowed_origin

    def _headers(self, status: int, content_length: int, include_cors: bool = True) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(content_length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if include_cors:
            self.send_header("Access-Control-Allow-Origin", self.server.allowed_origin)
            self.send_header("Vary", "Origin")
        self.end_headers()

    def _json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._headers(status, len(body))
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        if not self._origin_is_allowed():
            self._headers(403, 0, include_cors=False)
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", self.server.allowed_origin)
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "X-Nexora-Request")
        self.send_header("Access-Control-Max-Age", "300")
        self.send_header("Vary", "Origin")
        if self.headers.get("Access-Control-Request-Private-Network") == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        if not self._origin_is_allowed():
            self._json(403, {"error": "Aanvraag afkomstig van een niet-toegestane NEXORA-origin."})
            return
        if self.path == "/v1/health":
            self._json(200, {"agentId": self.server.agent_id, "version": AGENT_VERSION, "status": "online"})
            return
        if self.path != "/v1/inventory":
            self._json(404, {"error": "Onbekend agent-endpoint."})
            return
        if self.headers.get("X-Nexora-Request") != "hardware-inventory":
            self._json(400, {"error": "Ongeldige aanvraag voor inventarisatie."})
            return
        elapsed = time.monotonic() - self.server.last_scan
        if elapsed < SCAN_COOLDOWN_SECONDS:
            self._json(429, {"error": "Wacht enkele seconden voordat je opnieuw inventariseert."})
            return
        self.server.last_scan = time.monotonic()
        try:
            self._json(200, collect_inventory(self.server.agent_id))
        except RuntimeError as error:
            self._json(503, {"error": str(error)})

    def log_message(self, format_string: str, *args: object) -> None:
        print(f"NEXORA-agent: {format_string % args}", file=sys.stderr)


def parse_origin(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https") or parsed.hostname not in ("localhost", "127.0.0.1"):
        raise argparse.ArgumentTypeError("Gebruik de lokale NEXORA-origin, bijvoorbeeld http://localhost:3000.")
    if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("", "/"):
        raise argparse.ArgumentTypeError("Geef alleen de origin op, zonder pad, query of inloggegevens.")
    return f"{parsed.scheme}://{parsed.netloc}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Read-only lokale NEXORA-agent voor Windows-inventarisatie.")
    parser.add_argument("--origin", required=True, type=parse_origin, help="Toegestane lokale NEXORA-origin.")
    arguments = parser.parse_args()
    if platform.system() != "Windows":
        parser.error("Deze agentversie werkt alleen op Windows.")
    agent_id = get_agent_id()
    server = AgentServer(("127.0.0.1", PORT), arguments.origin, agent_id)
    print(f"NEXORA-agent {AGENT_VERSION} luistert alleen op 127.0.0.1:{PORT}.")
    print(f"Toegestane app-origin: {arguments.origin}")
    print("Druk Ctrl+C om de agent veilig te stoppen.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nNEXORA-agent wordt gestopt.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
