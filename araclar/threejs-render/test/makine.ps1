$ErrorActionPreference='Stop'
$cpu=Get-CimInstance Win32_Processor
$system=Get-CimInstance Win32_ComputerSystem
$os=Get-CimInstance Win32_OperatingSystem
$dockerInfo=(& docker info --format '{{json .}}') | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Docker bilgisi okunamadı.' }
$result=[ordered]@{
  islemci=@($cpu | ForEach-Object Name)
  mantiksal_cekirdek=($cpu | Measure-Object NumberOfLogicalProcessors -Sum).Sum
  ram_bayt=$system.TotalPhysicalMemory
  gpu=@(Get-CimInstance Win32_VideoController | ForEach-Object Name)
  isletim_sistemi=$os.Caption
  os_surumu=$os.Version
  docker=[ordered]@{surum=$dockerInfo.ServerVersion;ortam=$dockerInfo.OperatingSystem;tur=$dockerInfo.OSType;mimari=$dockerInfo.Architecture;cekirdek=$dockerInfo.NCPU;ram_bayt=$dockerInfo.MemTotal;kernel=$dockerInfo.KernelVersion}
}
$root='veri/b2-kanit/lider-denetimi'
New-Item -ItemType Directory -Force $root | Out-Null
$result | ConvertTo-Json -Depth 5 | Tee-Object -FilePath "$root/makine.json"
