# Alleen-lezen inventaris voor de NEXORA-agent. Verzamelt geen gebruikersnamen, documenten, processen of browsergegevens.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$warnings = New-Object System.Collections.Generic.List[string]
function Read-Cim([string]$Class, [string]$Label, [string]$Filter) {
  try {
    if ($Filter) { return @(Get-CimInstance -ClassName $Class -Filter $Filter -ErrorAction Stop) }
    return @(Get-CimInstance -ClassName $Class -ErrorAction Stop)
  } catch { $warnings.Add($Label + ' kon niet worden uitgelezen.'); return @() }
}
function Text-Value($Object, [string]$Property) {
  if ($null -eq $Object) { return $null }
  $value = $Object.$Property
  if ([string]::IsNullOrWhiteSpace([string]$value)) { return $null }
  return [string]$value
}
function Number-Value($Value) {
  if ($null -eq $Value) { return $null }
  try { $number = [double]$Value } catch { return $null }
  if ($number -lt 0 -or $number -gt 1e15) { return $null }
  return $number
}

$computer = Read-Cim 'Win32_ComputerSystem' 'Computergegevens' | Select-Object -First 1
$bios = Read-Cim 'Win32_BIOS' 'BIOS-gegevens' | Select-Object -First 1
$product = Read-Cim 'Win32_ComputerSystemProduct' 'Systeemidentificatie' | Select-Object -First 1
$board = Read-Cim 'Win32_BaseBoard' 'Moederbordgegevens' | Select-Object -First 1
$os = Read-Cim 'Win32_OperatingSystem' 'Besturingssysteem' | Select-Object -First 1
$enclosure = Read-Cim 'Win32_SystemEnclosure' 'Behuizing' | Select-Object -First 1
$processors = @(Read-Cim 'Win32_Processor' 'Processorgegevens')
$modules = @(Read-Cim 'Win32_PhysicalMemory' 'Geheugenmodules')
$arrays = @(Read-Cim 'Win32_PhysicalMemoryArray' 'Geheugenslots')
$disks = @(Read-Cim 'Win32_DiskDrive' 'Fysieke schijven')
$volumes = @(Read-Cim 'Win32_LogicalDisk' 'Volumes' 'DriveType = 3')
$configs = @(Read-Cim 'Win32_NetworkAdapterConfiguration' 'Netwerkadapters' 'IPEnabled = True')
$adapters = @(Read-Cim 'Win32_NetworkAdapter' 'Adaptergegevens')
$gpus = @(Read-Cim 'Win32_VideoController' 'Grafische adapters')
$physical = @()
try { $physical = @(Get-PhysicalDisk -ErrorAction Stop) } catch { $warnings.Add('Het type van de schijven kon niet worden vastgesteld.') }

$chassis = @()
if ($enclosure -and $enclosure.ChassisTypes) { $chassis = @($enclosure.ChassisTypes | ForEach-Object { [int]$_ }) }
$maker = [string]$computer.Manufacturer + ' ' + [string]$computer.Model
$category = if ($maker -match 'Virtual Machine|VMware|VirtualBox|QEMU|KVM|HVM domU|Virtual Platform') { 'virtual_machine' }
  elseif ($os -and [int]$os.ProductType -ne 1) { 'server' }
  elseif ($chassis | Where-Object { $_ -in 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32 }) { 'laptop' }
  else { 'desktop' }

$storage = foreach ($disk in $disks) {
  $info = $physical | Where-Object { [string]$_.DeviceId -eq [string]$disk.Index } | Select-Object -First 1
  $media = if ($info -and [string]$info.BusType -eq 'NVMe') { 'NVMe' }
    elseif ($info -and [string]$info.MediaType -in 'SSD', 'HDD') { [string]$info.MediaType }
    elseif ($disk.MediaType -match 'Fixed hard disk') { 'Vaste schijf (type onbekend)' }
    else { Text-Value $disk 'MediaType' }
  @{ manufacturer = Text-Value $disk 'Manufacturer'; model = Text-Value $disk 'Model'; mediaType = $media; sizeBytes = Number-Value $disk.Size }
}
$volumeData = foreach ($volume in $volumes) {
  @{ driveLetter = Text-Value $volume 'DeviceID'; fileSystem = Text-Value $volume 'FileSystem'; totalBytes = Number-Value $volume.Size; freeBytes = Number-Value $volume.FreeSpace }
}
$networkData = foreach ($config in $configs) {
  $adapter = $adapters | Where-Object { $_.DeviceID -eq [string]$config.Index } | Select-Object -First 1
  @{
    name = Text-Value $adapter 'NetConnectionID'; description = Text-Value $config 'Description'; adapterType = Text-Value $adapter 'AdapterType'
    macAddress = Text-Value $config 'MACAddress'; ipAddresses = @($config.IPAddress | Where-Object { $_ })
    connected = if ($adapter) { [bool]$adapter.NetEnabled } else { $null }; speedBps = if ($adapter) { Number-Value $adapter.Speed } else { $null }
  }
}
$gpuData = foreach ($gpu in $gpus) {
  @{ name = Text-Value $gpu 'Name'; manufacturer = Text-Value $gpu 'AdapterCompatibility'; videoMemoryBytes = Number-Value $gpu.AdapterRAM; driverVersion = Text-Value $gpu 'DriverVersion' }
}

# Alleen software die voor de hele computer is geinstalleerd; gegevens uit gebruikersprofielen blijven buiten beschouwing.
$software = New-Object System.Collections.Generic.List[object]
foreach ($path in 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall') {
  if (-not (Test-Path $path)) { continue }
  foreach ($key in @(Get-ChildItem $path -ErrorAction SilentlyContinue)) {
    $name = [string]$key.GetValue('DisplayName')
    if ([string]::IsNullOrWhiteSpace($name) -or $key.GetValue('SystemComponent') -eq 1) { continue }
    $software.Add([pscustomobject]@{ name = $name; version = [string]$key.GetValue('DisplayVersion'); vendor = [string]$key.GetValue('Publisher') })
  }
}

$memoryTypes = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 34 = 'DDR5' }
$architectures = @{ 0 = 'x86'; 5 = 'ARM'; 9 = 'x64'; 12 = 'ARM64' }
$speed = ($modules | Where-Object { $_.Speed } | Measure-Object -Property Speed -Maximum).Maximum
$result = @{
  category = $category
  system = @{
    hostname = Text-Value $computer 'Name'; manufacturer = Text-Value $computer 'Manufacturer'; model = Text-Value $computer 'Model'
    serialNumber = Text-Value $bios 'SerialNumber'; uuid = Text-Value $product 'UUID'
    biosVersion = Text-Value $bios 'SMBIOSBIOSVersion'; biosManufacturer = Text-Value $bios 'Manufacturer'
    baseboardManufacturer = Text-Value $board 'Manufacturer'; baseboardModel = Text-Value $board 'Product'
    operatingSystem = Text-Value $os 'Caption'; osVersion = Text-Value $os 'Version'; osBuild = Text-Value $os 'BuildNumber'
    installDate = if ($os -and $os.InstallDate) { $os.InstallDate.ToString('yyyy-MM-dd') } else { $null }
    architecture = Text-Value $os 'OSArchitecture'
  }
  processor = @{
    manufacturer = ($processors | ForEach-Object { Text-Value $_ 'Manufacturer' } | Select-Object -Unique) -join ', '
    model = ($processors | ForEach-Object { Text-Value $_ 'Name' } | Select-Object -Unique) -join ', '
    physicalCores = if ($processors.Count) { Number-Value ($processors | Measure-Object NumberOfCores -Sum).Sum } else { $null }
    logicalProcessors = if ($processors.Count) { Number-Value ($processors | Measure-Object NumberOfLogicalProcessors -Sum).Sum } else { $null }
    maxClockMhz = if ($processors.Count) { Number-Value ($processors | Measure-Object MaxClockSpeed -Maximum).Maximum } else { $null }
    architecture = if ($processors.Count) { $architectures[[int]$processors[0].Architecture] } else { $null }
  }
  memory = @{
    totalBytes = if ($computer) { Number-Value $computer.TotalPhysicalMemory } else { $null }
    availableBytes = if ($os) { (Number-Value $os.FreePhysicalMemory) * 1024 } else { $null }
    type = ($modules | ForEach-Object { $memoryTypes[[int]$_.SMBIOSMemoryType] } | Where-Object { $_ } | Select-Object -Unique) -join ', '
    speedMhz = Number-Value $speed
    slotsUsed = if ($modules.Count) { [double]$modules.Count } else { $null }
    slotsTotal = if ($arrays.Count) { Number-Value ($arrays | Measure-Object MemoryDevices -Sum).Sum } else { $null }
  }
  storage = @($storage); volumes = @($volumeData); network = @($networkData); gpu = @($gpuData)
  software = @($software | Sort-Object name, version -Unique | Select-Object -First 2000)
  warnings = @($warnings)
}
# Base64 maakt de uitvoer onafhankelijk van de codetabel van de console.
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $result -Depth 6 -Compress)))
